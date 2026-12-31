import dns from 'dns';

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/g;

// Known hosting/registrar/ISP/marketplace domains whose contact addresses
// routinely appear on default parked/CMS pages. Never mail these as owners.
const HOSTING_REGISTRAR_DOMAINS = new Set<string>([
    'gabia.com', 'softmart.ru', 'namespace.ge', '1e9.dev',
    'godaddy.com', 'namecheap.com', 'porkbun.com', 'sedo.com', 'dan.com', 'afternic.com', 'flippa.com',
    'ionos.com', 'bluehost.com', 'hostgator.com', 'siteground.com', 'hostinger.com', 'bodis.com',
    'wordpress.com', 'wix.com', 'wixpress.com', 'squarespace.com', 'shopify.com', 'cloudflare.com', 'fastly.com',
    'reg.ru', 'nic.ru', 'web.com', 'tucows.com', 'enom.com', 'networksolutions.com', 'ovh.com', 'ovh.net',
    'publicdomainregistry.com', 'gandi.net', 'name.com', 'centralnic.com', 'hexonet.net',
    'google.com', 'googlemail.com', 'microsoft.com', 'live.com', 'yahoo.com', 'outlook.com',
    'amazon.com', 'azure.com', 'mozilla.org', 'protonmail.com', 'pm.me',
    'mailchimp.com', 'sendgrid.net', 'zoho.com', 'yandex.ru', 'mail.ru',
    'sentry.io', 'schemas.org', 'w3.org', 'example.com', 'example.org', 'example.net',
    'privacyguardian.org', 'whoisguard.com', 'withheldforprivacy.com', 'contactprivacy.com',
    'domainsbyproxy.com', 'whoisprivacyprotect.com', 'perfectprivacy.com', 'redactedforprivacy.com',
    'markmonitor.com', 'cscglobal.com', 'cscdbs.com', 'safenames.net', 'comlaude.com',
    'corporatedomains.com', '101domain.com', 'brandmonitor.com', 'corsearch.com',
    'namebright.com', 'dynadot.com', 'sav.com', 'spaceship.com', 'epik.com',
    'register.com', 'hover.com', 'dreamhost.com', 'secureserver.net', 'registrar-servers.com',
    'domaincontrol.com', 'whoisprivacycorp.com', 'whoisproxy.com', 'privacyprotect.org',
    'protecteddomainservices.com', 'proxydomain.com', 'identityprotect.org',
    'moniker.com', 'key-systems.net', 'rrpproxy.net', 'squarespacedomains.com', 'googledomains.com',
]);

const DECISION_MAKER_PREFIXES = new Set([
    'founder', 'founders', 'ceo', 'hello', 'hi', 'contact', 'info', 'sales',
    'business', 'partnerships', 'press', 'team', 'office', 'marketing', 'inquiries', 'enquiries',
]);

const OPS_PREFIXES = new Set([
    'support', 'help', 'admin', 'webmaster', 'privacy', 'legal', 'security', 'billing', 'careers', 'jobs', 'hr',
]);

const JUNK_LOCAL_PART_REGEX = /^(example|test|domain|yourname|username|email|sample|sentry|root)$|(abuse|dmca|takedown|spamtrap|complaints?|phishing|mailer[-_.]?daemon|postmaster|hostmaster|no[-_.]?reply|do[-_.]?not[-_.]?reply|unsubscribe|bounces?|whois|registrar)/i;
const PLACEHOLDER_DOMAIN_REGEX = /@(example|test|domain|yourdomain|email|sample|sentry|wixpress)\.(com|net|org|io|email)$/i;
const FREE_MAIL_REGEX = /@(gmail|hotmail|outlook|yahoo|icloud|proton|protonmail|mail\.ru|aol|live)\./i;
const ASSET_EXT_REGEX = /\.(png|jpg|jpeg|gif|svg|webp|css|js|mjs|cjs|woff2|woff|ttf|eot|mp4|mp3|pdf|zip|ico)$/i;
const PRIVACY_EMAIL_REGEX = /(privacy|proxy|whoisguard|redacted|withheldforprivacy|contactprivacy|domainsbyproxy|abuse[^@]*@|registrar|markmonitor|cscglobal|safenames|comlaude|corporatedomains)/i;

const PARKED_HTML_PATTERNS: Array<{ re: RegExp; reason: string }> = [
    { re: /this domain is for sale/i, reason: 'Domain for-sale landing page' },
    { re: /buy this domain/i, reason: 'Domain for-sale landing page' },
    { re: /domain may be for sale/i, reason: 'Parked domain page' },
    { re: /parked free,\s*courtesy of/i, reason: 'Registrar parking page' },
    { re: /dan\.com\/buy-domain/i, reason: 'Dan.com for-sale page' },
    { re: /sedoparking\.com|sedo\.com\/search\/details/i, reason: 'Sedo parking page' },
    { re: /hugedomains\.com/i, reason: 'HugeDomains for-sale page' },
    { re: /afternic\.com\/forsale|afternic\.com\/domain/i, reason: 'Afternic for-sale page' },
    { re: /bodis\.com|parkingcrew\.net/i, reason: 'Domain parking network' },
    { re: /godaddy\.com\/domainsearch|lander\.godaddy/i, reason: 'GoDaddy parking page' },
    { re: /inquire about this domain/i, reason: 'Domain inquiry landing page' },
];

/**
 * Quick deliverability check: does the domain have an MX record?
 */
export async function hasMxRecord(domain: string): Promise<boolean> {
    const clean = domain.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');
    try {
        const records = await new Promise<dns.MxRecord[]>((resolve, reject) => {
            dns.resolveMx(clean, (err, res) => (err ? reject(err) : resolve(res)));
        });
        return Array.isArray(records) && records.length > 0;
    } catch {
        return false;
    }
}

async function fetchWithTimeout(
    url: string,
    timeoutMs = 7000,
): Promise<{ html: string; finalUrl: string; status: number }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            signal: controller.signal,
            redirect: 'follow',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
            },
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            return { html: '', finalUrl: response.url || url, status: response.status };
        }

        const contentType = response.headers.get('content-type') || '';
        if (contentType && !/html|xml|text|json/i.test(contentType)) {
            return { html: '', finalUrl: response.url || url, status: response.status };
        }

        const html = (await response.text()).slice(0, 350_000);
        return { html, finalUrl: response.url || url, status: response.status };
    } catch (e: unknown) {
        clearTimeout(timeoutId);
        const err = e as { name?: string; message?: string };
        if (err?.name === 'AbortError') {
            throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
        }
        throw new Error(`Request to ${url} failed: ${err?.message || 'network error'}`);
    }
}

async function fetchFirstHtml(
    urls: string[],
    timeoutMs: number,
): Promise<{ html: string; finalUrl: string; error?: string }> {
    if (urls.length === 0) return { html: '', finalUrl: '' };
    const controllers = urls.map(() => new AbortController());
    let lastError: string | undefined;

    return new Promise((resolve) => {
        let settled = false;
        let remaining = urls.length;

        const finish = (result: { html: string; finalUrl: string; error?: string }) => {
            if (settled) return;
            settled = true;
            controllers.forEach((c) => c.abort());
            resolve(result);
        };

        urls.forEach((url, i) => {
            const controller = controllers[i];
            const timer = setTimeout(() => controller.abort(), timeoutMs);

            fetch(url, {
                signal: controller.signal,
                redirect: 'follow',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
            })
                .then(async (response) => {
                    if (!response.ok) return;
                    const contentType = response.headers.get('content-type') || '';
                    if (contentType && !/html|xml|text|json/i.test(contentType)) return;
                    const html = (await response.text()).slice(0, 350_000);
                    if (html) {
                        finish({ html, finalUrl: response.url || url });
                    }
                })
                .catch((e: unknown) => {
                    const err = e as { name?: string; message?: string };
                    if (err?.name === 'AbortError') {
                        lastError = `Request to ${url} timed out after ${timeoutMs}ms`;
                    } else {
                        lastError = `Request to ${url} failed: ${err?.message || 'network error'}`;
                    }
                })
                .finally(() => {
                    clearTimeout(timer);
                    remaining--;
                    if (!settled && remaining === 0) {
                        settled = true;
                        resolve({ html: '', finalUrl: '', error: lastError });
                    }
                });
        });
    });
}

/**
 * Decodes Cloudflare's XOR-obfuscated email hex string (data-cfemail / email-protection#HEX).
 */
export function decodeCloudflareEmail(hex: string): string | null {
    const clean = (hex || '').trim().replace(/^#/, '');
    if (clean.length < 4 || clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) return null;
    try {
        const key = parseInt(clean.slice(0, 2), 16);
        let decoded = '';
        for (let i = 2; i < clean.length; i += 2) {
            const byte = parseInt(clean.slice(i, i + 2), 16);
            decoded += String.fromCharCode(byte ^ key);
        }
        return decoded.includes('@') ? decoded.trim().toLowerCase() : null;
    } catch {
        return null;
    }
}

function decodeHtmlEntities(input: string): string {
    return input
        .replace(/&#(\d+);/g, (_, num) => {
            const code = Number(num);
            return Number.isFinite(code) && code > 0 && code < 1114111 ? String.fromCharCode(code) : _;
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 && code < 1114111 ? String.fromCharCode(code) : _;
        })
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&nbsp;/gi, ' ');
}

function isUsableEmail(email: string): boolean {
    const clean = email.trim().toLowerCase();
    const parts = clean.split('@');
    if (parts.length !== 2) return false;
    const [local, domainPart] = parts;
    if (!local || !domainPart || !domainPart.includes('.')) return false;
    if (clean.length > 120) return false;
    if (ASSET_EXT_REGEX.test(clean)) return false;
    if (JUNK_LOCAL_PART_REGEX.test(local)) return false;
    if (PLACEHOLDER_DOMAIN_REGEX.test(clean)) return false;
    if (FREE_MAIL_REGEX.test(clean)) return false;
    return true;
}

/**
 * Extracts emails from HTML using:
 *  - Cloudflare data-cfemail & /cdn-cgi/l/email-protection#HEX decoding
 *  - HTML entity decoding (&#64;, &#x40;)
 *  - mailto: URI parsing
 *  - JSON-LD <script type="application/ld+json"> email fields
 *  - Regex fallback
 */
export function extractEmails(html: string): string[] {
    if (!html) return [];
    const found = new Set<string>();

    // 1. Cloudflare email obfuscation
    const cfAttrRegex = /data-cfemail=["']([0-9a-fA-F]+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = cfAttrRegex.exec(html)) !== null) {
        const decoded = decodeCloudflareEmail(m[1]);
        if (decoded && isUsableEmail(decoded)) found.add(decoded);
    }
    const cfPathRegex = /\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)/g;
    while ((m = cfPathRegex.exec(html)) !== null) {
        const decoded = decodeCloudflareEmail(m[1]);
        if (decoded && isUsableEmail(decoded)) found.add(decoded);
    }

    // 2. Decode HTML entities so &#64; / &#x40; become real @ addresses
    const decodedHtml = decodeHtmlEntities(html);

    // 3. mailto: links
    const mailtoRegex = /mailto:([^"'?\s<>]+)/gi;
    while ((m = mailtoRegex.exec(decodedHtml)) !== null) {
        try {
            const addr = decodeURIComponent(m[1]).trim().toLowerCase().replace(/^[,;]+|[,;]+$/g, '');
            if (isUsableEmail(addr)) found.add(addr);
        } catch {
            /* ignore malformed URI */
        }
    }

    // 4. JSON-LD email fields
    const ldJsonRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    while ((m = ldJsonRegex.exec(decodedHtml)) !== null) {
        const block = m[1] || '';
        const emailFieldRegex = /"email"\s*:\s*"([^"]+)"/gi;
        let em: RegExpExecArray | null;
        while ((em = emailFieldRegex.exec(block)) !== null) {
            const addr = em[1].replace(/^mailto:/i, '').trim().toLowerCase();
            if (isUsableEmail(addr)) found.add(addr);
        }
    }

    // 5. General regex scan across decoded HTML
    const matches = decodedHtml.match(EMAIL_REGEX) || [];
    for (const raw of matches) {
        const clean = raw.toLowerCase();
        if (isUsableEmail(clean)) found.add(clean);
    }

    return Array.from(found);
}

/**
 * Detects parked domains and for-sale landing pages so we don't pitch domainers.
 */
export function detectParkedPage(html: string, finalUrl = ''): { isParked: boolean; reason?: string } {
    if (finalUrl) {
        try {
            const host = new URL(finalUrl).hostname.toLowerCase();
            if (/(^|\.)(dan\.com|afternic\.com|sedo\.com|sedoparking\.com|bodis\.com|hugedomains\.com|parkingcrew\.net|atom\.com|sav\.com)$/.test(host)) {
                return { isParked: true, reason: `Redirects to marketplace/parking host (${host})` };
            }
        } catch {
            /* ignore invalid URL */
        }
    }

    if (!html) return { isParked: false };
    for (const { re, reason } of PARKED_HTML_PATTERNS) {
        if (re.test(html)) {
            return { isParked: true, reason };
        }
    }
    return { isParked: false };
}

/**
 * Extracts concise company context (<title>, meta description, <h1>) for pitch personalization.
 */
export function extractSiteContext(html: string): { companyName?: string; companySummary?: string } {
    if (!html) return {};
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const metaDescMatch =
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
        html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);

    const stripTags = (s: string) =>
        decodeHtmlEntities(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

    const rawTitle = titleMatch ? stripTags(titleMatch[1]) : '';
    const companyName = rawTitle
        ? rawTitle.split(/[|—–:•]/)[0]?.trim().slice(0, 70) || undefined
        : undefined;

    const desc = metaDescMatch ? stripTags(metaDescMatch[1]) : '';
    const h1 = h1Match ? stripTags(h1Match[1]) : '';
    const summaryCandidate = desc || h1 || rawTitle;
    const companySummary = summaryCandidate ? summaryCandidate.slice(0, 240) : undefined;

    return { companyName, companySummary };
}

/**
 * Discovers contact/about/imprint/team/legal subpage links on the same domain.
 */
function extractContactLinks(homepageHtml: string, baseDomain: string): string[] {
    const links: string[] = [];
    const hrefRegex = /href=["']([^"'#]+)["']/gi;
    let match: RegExpExecArray | null;

    while ((match = hrefRegex.exec(homepageHtml)) !== null) {
        const urlStr = match[1];
        if (!urlStr) continue;
        if (/^(mailto:|tel:|javascript:)/i.test(urlStr)) continue;

        try {
            const isCandidate = /(contact|about|imprint|impressum|legal|team|press|support|help|inquiry|inquiries|company)/i.test(urlStr);
            if (!isCandidate) continue;

            if (urlStr.startsWith('/') || urlStr.startsWith('./') || urlStr.startsWith('../')) {
                links.push(urlStr);
            } else if (/^https?:\/\//i.test(urlStr)) {
                const parsed = new URL(urlStr);
                if (parsed.hostname.toLowerCase().endsWith(baseDomain)) {
                    links.push(urlStr);
                }
            }
        } catch {
            /* ignore malformed URL */
        }
    }

    return Array.from(new Set(links));
}

function isHostingOrRegistrar(domainPart: string): boolean {
    if (HOSTING_REGISTRAR_DOMAINS.has(domainPart)) return true;
    for (const d of HOSTING_REGISTRAR_DOMAINS) {
        if (domainPart.endsWith(`.${d}`)) return true;
    }
    return false;
}

function scoreEmailCandidate(email: string, target: string): number {
    const [local = '', domainPart = ''] = email.toLowerCase().split('@');
    if (!local || !domainPart) return -1;
    if (isHostingOrRegistrar(domainPart)) return -1;
    if (JUNK_LOCAL_PART_REGEX.test(local)) return -1;

    const isOwnerDomain = domainPart === target || domainPart.endsWith(`.${target}`);
    if (isOwnerDomain) {
        if (DECISION_MAKER_PREFIXES.has(local)) return 120;
        if (OPS_PREFIXES.has(local)) return 75;
        return 105; // personal/named address on owner domain
    }

    // Off-domain business email (e.g. holding company)
    return 30;
}

/**
 * Ranks discovered emails best-first; excludes hosting/registrar/junk addresses.
 */
export function rankContactEmails(emails: string[], targetDomain: string): string[] {
    const target = targetDomain.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');
    const unique = Array.from(new Set(emails.map(e => e.trim().toLowerCase()).filter(isUsableEmail)));

    return unique
        .map(email => ({ email, score: scoreEmailCandidate(email, target) }))
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .map(item => item.email);
}

/**
 * Picks the highest-ranked owner contact email for a target domain, or null.
 */
export function selectOwnerEmail(emails: string[], targetDomain: string): string | null {
    const ranked = rankContactEmails(emails, targetDomain);
    return ranked.length > 0 ? ranked[0] : null;
}

/**
 * Fallback RDAP lookup to extract non-privacy registrant/admin email when websites don't list one.
 */
export async function fetchRdapContactEmail(domain: string): Promise<string | null> {
    const clean = domain.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
        const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(clean)}`, {
            signal: controller.signal,
            headers: {
                Accept: 'application/rdap+json, application/json',
                'User-Agent': 'DomainLiq-Outbound-Agent/1.0',
            },
        });
        if (!res.ok) return null;
        const data = await res.json();
        const candidates: string[] = [];

        const walkEntities = (entities: unknown) => {
            if (!Array.isArray(entities)) return;
            for (const ent of entities) {
                const roles = Array.isArray((ent as { roles?: unknown }).roles)
                    ? (ent as { roles: unknown[] }).roles.map(r => String(r).toLowerCase())
                    : [];
                if (roles.some(r => r === 'registrar' || r === 'abuse' || r === 'reseller' || r === 'noc')) {
                    continue;
                }
                const vcard = (ent as { vcardArray?: unknown[] })?.vcardArray;
                if (Array.isArray(vcard) && Array.isArray(vcard[1])) {
                    for (const prop of vcard[1]) {
                        if (Array.isArray(prop) && prop[0] === 'email' && typeof prop[3] === 'string') {
                            candidates.push(prop[3].trim().toLowerCase());
                        }
                    }
                }
                walkEntities((ent as { entities?: unknown })?.entities);
            }
        };

        walkEntities(data?.entities);
        const filtered = candidates.filter(em => isUsableEmail(em) && !PRIVACY_EMAIL_REGEX.test(em));
        return selectOwnerEmail(filtered, clean);
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Backward-compatible email scraper returning discovered email addresses.
 */
export async function scrapeDomainEmails(domain: string): Promise<string[]> {
    const enriched = await enrichProspectDomain(domain);
    if (enriched.scrapeError && enriched.emails.length === 0) {
        throw new Error(enriched.scrapeError);
    }
    return enriched.emails;
}

export interface EnrichmentHints {
    discoveredEmails?: string[];
    companyName?: string | null;
    companySummary?: string | null;
}

export interface EnrichedProspect {
    hasMx: boolean;
    isParked: boolean;
    parkedReason?: string;
    companyName?: string;
    companySummary?: string;
    emails: string[];
    bestEmail: string | null;
    emailSource?: 'website' | 'rdap' | 'scout';
    fitBonus: number;
    scrapeError?: string;
}

export function calculateFitScore(params: {
    baseScore: number;
    hasActiveSite: boolean;
    bestEmail: string | null;
    targetDomain: string;
}): number {
    let score = params.baseScore;
    if (params.hasActiveSite) score += 10;

    if (params.bestEmail) {
        const cleanTarget = params.targetDomain.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '');
        const [local = '', domainPart = ''] = params.bestEmail.toLowerCase().split('@');
        const isOwnerDomain = domainPart === cleanTarget || domainPart.endsWith(`.${cleanTarget}`);
        if (isOwnerDomain) {
            score += 15;
            if (DECISION_MAKER_PREFIXES.has(local)) {
                score += 5;
            }
        } else {
            score -= 10;
        }
    }

    return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Full prospect enrichment pipeline:
 *  - MX deliverability check
 *  - Homepage + up to 4 contact/imprint/team/legal subpages
 *  - Parked/for-sale detection
 *  - Company name & summary extraction
 *  - Cloudflare, entity, mailto, JSON-LD email extraction
 *  - RDAP non-privacy email fallback
 */
export async function enrichProspectDomain(
    domain: string,
    hints: EnrichmentHints = {},
): Promise<EnrichedProspect> {
    const cleanDomain = domain.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');

    let hasMx = true;
    try {
        hasMx = await hasMxRecord(cleanDomain);
    } catch {
        hasMx = true;
    }

    const emailSet = new Set<string>(
        (hints.discoveredEmails || []).map(e => e.trim().toLowerCase()).filter(isUsableEmail),
    );
    let companyName = hints.companyName || undefined;
    let companySummary = hints.companySummary || undefined;

    if (!hasMx) {
        return {
            hasMx: false,
            isParked: false,
            companyName,
            companySummary,
            emails: Array.from(emailSet),
            bestEmail: null,
            fitBonus: 0,
        };
    }

    let homepageHtml = '';
    let finalUrl = '';
    let baseOriginUrl = '';
    let lastFetchError: string | undefined;

    // Race apex and www over HTTPS in parallel (4.5s), then HTTP fallback (3.5s) only if needed.
    let homeRes = await fetchFirstHtml(
        [`https://${cleanDomain}`, `https://www.${cleanDomain}`],
        4500,
    );
    if (!homeRes.html) {
        lastFetchError = homeRes.error;
        homeRes = await fetchFirstHtml(
            [`http://${cleanDomain}`, `http://www.${cleanDomain}`],
            3500,
        );
        if (!homeRes.html && homeRes.error) {
            lastFetchError = homeRes.error;
        }
    }

    if (homeRes.html) {
        homepageHtml = homeRes.html;
        finalUrl = homeRes.finalUrl;
        try {
            baseOriginUrl = new URL(homeRes.finalUrl).origin;
        } catch {
            baseOriginUrl = `https://${cleanDomain}`;
        }
    }

    let parkedReason: string | undefined;
    let websiteFoundEmail = false;

    if (homepageHtml) {
        const parkedCheck = detectParkedPage(homepageHtml, finalUrl);
        if (parkedCheck.isParked) {
            parkedReason = parkedCheck.reason;
            return {
                hasMx: true,
                isParked: true,
                parkedReason,
                companyName,
                companySummary,
                emails: [],
                bestEmail: null,
                fitBonus: 0,
            };
        }

        const ctx = extractSiteContext(homepageHtml);
        if (!companyName && ctx.companyName) companyName = ctx.companyName;
        if (ctx.companySummary && (!companySummary || ctx.companySummary.length > companySummary.length)) {
            companySummary = ctx.companySummary;
        }

        for (const em of extractEmails(homepageHtml)) {
            emailSet.add(em);
            websiteFoundEmail = true;
        }

        // Crawl up to 4 priority contact/imprint/team/legal subpages
        const discoveredLinks = extractContactLinks(homepageHtml, cleanDomain);
        const fallbacks = ['/contact', '/contact-us', '/about', '/about-us', '/imprint', '/impressum', '/team', '/press'];
        const pathsToCrawl = Array.from(new Set([...discoveredLinks, ...fallbacks])).slice(0, 4);

        const subResults = await Promise.allSettled(
            pathsToCrawl.map(async (path) => {
                const fullUrl = /^https?:\/\//i.test(path)
                    ? path
                    : `${baseOriginUrl}${path.startsWith('/') ? path : `/${path}`}`;
                return fetchWithTimeout(fullUrl, 4500);
            }),
        );

        for (const sr of subResults) {
            if (sr.status !== 'fulfilled' || !sr.value.html) continue;
            for (const em of extractEmails(sr.value.html)) {
                emailSet.add(em);
                websiteFoundEmail = true;
            }
        }
    }

    const allEmails = Array.from(emailSet);
    let bestEmail = selectOwnerEmail(allEmails, cleanDomain);
    let emailSource: 'website' | 'rdap' | 'scout' | undefined = bestEmail
        ? (websiteFoundEmail ? 'website' : 'scout')
        : undefined;

    // Fallback to RDAP if no email found on site
    if (!bestEmail) {
        const rdapEmail = await fetchRdapContactEmail(cleanDomain);
        if (rdapEmail) {
            allEmails.push(rdapEmail);
            bestEmail = rdapEmail;
            emailSource = 'rdap';
        }
    }

    return {
        hasMx: true,
        isParked: false,
        companyName,
        companySummary,
        emails: Array.from(new Set(allEmails)),
        bestEmail,
        emailSource,
        fitBonus: homepageHtml ? 10 : 0,
        scrapeError: !homepageHtml && !bestEmail ? lastFetchError : undefined,
    };
}
