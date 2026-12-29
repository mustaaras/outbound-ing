import dns from 'dns';
import { REGISTRABLE_TLDS } from './tlds-whitelist';

// Create a pool of custom DNS resolvers with a low timeout (1.2 seconds) to prevent worker blockages.
// We rotate queries across these networks to disperse concurrent load.
const resolvers = [
    ['1.1.1.1', '1.0.0.1'], // Cloudflare
    ['8.8.8.8', '8.8.4.4'], // Google
    ['9.9.9.9', '149.112.112.112'], // Quad9
    ['208.67.222.222', '208.67.220.220'], // OpenDNS
    ['94.140.14.14', '94.140.15.15'], // AdGuard
    ['156.154.70.1', '156.154.71.1'], // Neustar/UltraDNS
    ['84.200.69.80', '84.200.70.40'], // DNS.Watch
    ['76.76.2.0', '76.76.10.0'] // Control D
].map(ips => {
    // Configure resolver options to fail quickly on hanging requests
    const res = new dns.Resolver({ timeout: 1200, tries: 1 });
    res.setServers(ips);
    return res;
});

let resolverIndex = 0;
function getResolver(): dns.Resolver {
    const res = resolvers[resolverIndex];
    resolverIndex = (resolverIndex + 1) % resolvers.length;
    return res;
}

function parseDomain(domainName: string): { baseName: string; tld: string } {
    const lower = domainName.toLowerCase();
    const dotIndex = lower.indexOf('.');
    if (dotIndex === -1) return { baseName: lower, tld: '' };
    return {
        baseName: lower.substring(0, dotIndex),
        tld: lower.substring(dotIndex + 1),
    };
}

/**
 * Executes a DNS query with rotating resolvers and retries on transient errors.
 */
async function queryWithRetry<T>(
    fn: (resolver: dns.Resolver, cb: (err: Error | null, res: T) => void) => void,
    retries = 2,
    delay = 50
): Promise<T> {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            return await new Promise<T>((resolve, reject) => {
                const resolver = getResolver();
                fn(resolver, (err, res) => {
                    if (err) reject(err);
                    else resolve(res);
                });
            });
        } catch (error: any) {
            const errCode = error.code || '';
            const isTransient = 
                errCode === 'ETIMEOUT' || 
                errCode === 'ESERVFAIL' || 
                errCode === 'ECONNREFUSED' ||
                errCode === 'TIMEOUT' ||
                errCode === 'SERVFAIL';
            
            if (isTransient && attempt < retries) {
                // Wait with backoff before retry
                await new Promise(resolve => setTimeout(resolve, delay * attempt));
                continue;
            }
            throw error;
        }
    }
    throw new Error('DNS query failed after retries');
}

/**
 * Checks if a domain is registered by querying SOA (accurate zone root indicator),
 * falling back to A records only if SOA fails with a transient error.
 */
async function checkDomainExists(domain: string): Promise<boolean> {
    // 1. Try SOA record first (authoritative and fast for zone roots)
    try {
        const soaRecord = await queryWithRetry<any>((resolver, cb) => {
            resolver.resolveSoa(domain, cb);
        });
        if (soaRecord) return true;
    } catch (err: any) {
        const code = err.code || '';
        // ENOTFOUND (NXDOMAIN) / EADDRNOTAVAIL mean the name truly does not exist,
        // so stop. ENODATA (no SOA record for this label) is ambiguous — many
        // second-level/ccTLD registrations have an A record but no SOA — so fall
        // through to the A-record check instead of declaring it free.
        if (code === 'ENOTFOUND' || code === 'EADDRNOTAVAIL') {
            return false;
        }
    }

    // 2. Try A record fallback (for domains with broken SOA or special ccTLD configs)
    try {
        const aRecords = await queryWithRetry<string[]>((resolver, cb) => {
            resolver.resolve4(domain, cb);
        });
        if (aRecords && aRecords.length > 0) {
            const firstIp = aRecords[0];
            // Known parking/wildcard/placeholder IPs that indicate the name is NOT
            // actually registered (e.g. 127.0.53.53 is ICANN's name-collision address
            // returned for undelegated/brand TLDs).
            const wildcardIps = ['64.70.19.203', '195.175.254.2', '127.0.53.53'];
            return !wildcardIps.includes(firstIp);
        }
    } catch {
        // Ignore error and default to false
    }

    return false;
}

/**
 * Check which of the whitelisted generic/country-code TLDs are taken for a given domain's base name.
 */
export async function checkTakenTlds(domainName: string): Promise<string[]> {
    const { baseName, tld } = parseDomain(domainName);
    if (!baseName) return [];

    // Exclude the domain's own TLD and TLDs known to return unreliable results.
    // `.ph` (and its second-levels like .net.ph/.com.ph) wildcard unregistered
    // names with A records, causing false positives, so they are skipped.
    const uniqueTlds = Array.from(new Set(REGISTRABLE_TLDS));
    const tldsToCheck = uniqueTlds.filter(
        t => t !== tld && t !== 'vg' && t !== 'ph' && !t.endsWith('.ph')
    );

    const CONCURRENCY_LIMIT = 80;
    const takenTlds: string[] = [];
    const failed: string[] = [];
    const queue = [...tldsToCheck];

    console.log(`[TLD Checker] Scanning ${tldsToCheck.length} TLDs for base name "${baseName}" (concurrency = ${CONCURRENCY_LIMIT}, resolvers = ${resolvers.length})...`);

    const startTime = Date.now();

    // Run a single concurrency-bounded pass. TLDs that hit transient DNS errors
    // are collected into `failed` instead of being silently dropped as "free".
    const scanPass = async (items: string[]) => {
        const q = [...items];
        const workers = Array(Math.min(CONCURRENCY_LIMIT, q.length))
            .fill(null)
            .map(async () => {
                while (q.length > 0) {
                    const checkTld = q.shift();
                    if (!checkTld) break;

                    const fullDomain = `${baseName}.${checkTld}`;
                    try {
                        const exists = await checkDomainExists(fullDomain);
                        if (exists) {
                            takenTlds.push(checkTld);
                        }
                    } catch {
                        // Defer to the retry pass rather than counting as free.
                        failed.push(checkTld);
                    }
                }
            });

        await Promise.all(workers);
    };

    await scanPass(queue);

    // Retry pass: recover TLDs lost to transient resolver errors so the result
    // isn't undercounted. Bounded to a few attempts with backoff.
    let attempt = 0;
    while (failed.length > 0 && attempt < 3) {
        attempt++;
        const retryBatch = failed.splice(0, failed.length);
        console.log(`[TLD Checker] Retry pass ${attempt}: re-checking ${retryBatch.length} failed TLDs...`);
        await new Promise(resolve => setTimeout(resolve, 200 * attempt));
        await scanPass(retryBatch);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    const unresolved = failed.length;
    console.log(`[TLD Checker] Finished scanning "${baseName}". Found ${takenTlds.length} taken extensions in ${duration}s.${unresolved ? ` (${unresolved} unresolved after retries)` : ''}`);
    return takenTlds;
}
