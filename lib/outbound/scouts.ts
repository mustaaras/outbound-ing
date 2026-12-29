import dns from 'dns';
import { checkTakenTlds } from '@/lib/tld-checker';
import type { DomainAnalysis } from '@/lib/outbound/analyzer';

export type ProspectSource =
    | 'taken_tlds'
    | 'crt_variants'
    | 'dns_variants'
    | 'common_crawl'
    | 'github'
    | 'hackernews'
    | 'npm_pypi'
    | 'appstore'
    | 'software_dirs'
    | 'openstreetmap'
    | 'web_keywords'
    | 'corporate';

export type CampaignScope =
    | 'taken_tlds'
    | 'crt_variants'
    | 'github'
    | 'hackernews'
    | 'appstore'
    | 'software_dirs'
    | 'local_biz'
    | 'web_keywords';

export const ALL_CAMPAIGN_SCOPES: CampaignScope[] = [
    'taken_tlds',
    'crt_variants',
    'github',
    'hackernews',
    'appstore',
    'software_dirs',
    'local_biz',
    'web_keywords',
];

export type ProspectAngle =
    | 'tld_upgrade'
    | 'brand_protection'
    | 'workaround_upgrade'
    | 'product_match'
    | 'keyword_match';

export interface DiscoveredProspect {
    domainName: string;
    source: ProspectSource;
    sourceUrl?: string;
    sourceNote: string;
    companyName?: string;
    companySummary?: string;
    discoveredEmails?: string[];
    angle: ProspectAngle;
    baseScore: number;
}

export type ScoutLogFn = (
    level: 'info' | 'success' | 'warning' | 'error',
    scope: string,
    message: string,
) => void | Promise<void>;

export const MAX_CAMPAIGN_PROSPECTS = Math.max(
    10,
    Number(process.env.OUTBOUND_MAX_PROSPECTS) || 180,
);

// Multi-part ccTLDs so root-domain extraction keeps e.g. "acme.co.uk" intact.
const MULTI_PART_TLDS = new Set([
    'co.uk', 'org.uk', 'me.uk', 'ac.uk', 'gov.uk', 'net.uk',
    'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
    'com.br', 'net.br', 'org.br', 'adv.br',
    'co.jp', 'ne.jp', 'or.jp', 'go.jp',
    'co.in', 'net.in', 'org.in', 'gen.in', 'firm.in',
    'co.nz', 'net.nz', 'org.nz',
    'co.za', 'org.za', 'net.za',
    'com.tr', 'net.tr', 'org.tr', 'gen.tr',
    'com.mx', 'org.mx', 'net.mx',
    'com.cn', 'net.cn', 'org.cn',
    'com.sg', 'com.hk', 'com.tw', 'co.kr', 'co.id', 'co.il', 'co.th',
    'com.ar', 'com.co', 'com.pe', 'com.pl', 'com.ua', 'com.eg', 'com.sa', 'com.ae',
    'eu.org', 'us.org', 'co.ke', 'co.ug',
]);

// Mega-platforms, hosting defaults, social networks, and domain marketplaces
// that should never be queued as outbound prospects.
const BLOCKED_ROOT_DOMAINS = new Set([
    'google.com', 'google.co.uk', 'gstatic.com', 'googleapis.com', 'youtube.com', 'youtu.be',
    'github.com', 'github.io', 'githubusercontent.com', 'gitlab.com', 'bitbucket.org',
    'linkedin.com', 'twitter.com', 'x.com', 'facebook.com', 'fb.com', 'instagram.com',
    'tiktok.com', 'pinterest.com', 'snapchat.com', 'threads.net', 'bsky.app', 'mastodon.social',
    'reddit.com', 'redd.it', 'quora.com', 'stackoverflow.com', 'stackexchange.com',
    'wikipedia.org', 'wikimedia.org', 'wikidata.org', 'wiktionary.org',
    'medium.com', 'substack.com', 'wordpress.com', 'blogspot.com', 'blogger.com', 'tumblr.com',
    'wixsite.com', 'wix.com', 'squarespace.com', 'webflow.io', 'notion.so', 'notion.site',
    'vercel.app', 'netlify.app', 'herokuapp.com', 'pages.dev', 'workers.dev', 'fly.dev',
    'railway.app', 'onrender.com', 'glitch.me', 'replit.com', 'replit.app', 'streamlit.app',
    'huggingface.co', 'colab.research.google.com', 'kaggle.com', 'arxiv.org', 'zenodo.org',
    'amazonaws.com', 'cloudfront.net', 'azurewebsites.net', 'windows.net', 'googleusercontent.com',
    'cloudflare.com', 'fastly.net', 'akamaized.net', 'firebaseapp.com', 'web.app',
    'npmjs.com', 'npmjs.org', 'pypi.org', 'python.org', 'crates.io', 'rubygems.org', 'docker.com',
    'f-droid.org', 'sourceforge.net', 'wordpress.org', 'mozilla.org',
    'apple.com', 'apps.apple.com', 'itunes.apple.com', 'play.google.com', 'microsoft.com',
    'amazon.com', 'amzn.to', 'ebay.com', 'etsy.com', 'shopify.com', 'myshopify.com',
    'producthunt.com', 'ycombinator.com', 'news.ycombinator.com', 'crunchbase.com', 'angellist.com',
    'wellfound.com', 'g2.com', 'capterra.com', 'trustpilot.com', 'glassdoor.com', 'indeed.com',
    'vimeo.com', 'twitch.tv', 'discord.com', 'discord.gg', 'slack.com', 'telegram.org', 't.me',
    'whatsapp.com', 'signal.org', 'zoom.us', 'loom.com', 'figma.com', 'canva.com', 'dribbble.com',
    'behance.net', 'deviantart.com', 'flickr.com', 'unsplash.com', 'pexels.com',
    'duckduckgo.com', 'bing.com', 'yahoo.com', 'baidu.com', 'yandex.ru', 'archive.org',
    'bit.ly', 'tinyurl.com', 't.co', 'ow.ly', 'buff.ly', 'lnkd.in', 'linktr.ee',
    // Registrars & marketplaces
    'godaddy.com', 'afternic.com', 'dan.com', 'sedo.com', 'bodis.com', 'parkingcrew.net',
    'hugedomains.com', 'flippa.com', 'namecheap.com', 'porkbun.com', 'dynadot.com',
    'spaceship.com', 'sav.com', 'atom.com', 'squadhelp.com', 'brandbucket.com', 'brandpa.com',
    'name.com', 'gandi.net', 'hover.com', 'networksolutions.com', 'bluehost.com', 'hostgator.com',
    'hostinger.com', 'ionos.com', 'ovh.com', 'hetzner.com', 'digitalocean.com', 'linode.com',
    'domainliq.com', 'httpslabs.com', 'outbound.ing', 'escrow.com',
    // Press / news aggregators
    'techcrunch.com', 'theverge.com', 'wired.com', 'forbes.com', 'bloomberg.com', 'reuters.com',
    'wsj.com', 'nytimes.com', 'bbc.com', 'bbc.co.uk', 'cnn.com', 'theguardian.com',
    'arstechnica.com', 'engadget.com', 'mashable.com', 'venturebeat.com', 'businessinsider.com',
    'cnbc.com', 'npr.org', 'axios.com', 'zdnet.com', 'cnet.com', 'pcmag.com',
    'example.com', 'example.org', 'example.net', 'localhost', 'invalid',
]);

const SOURCE_PRIORITY: Record<ProspectSource, number> = {
    taken_tlds: 100,
    crt_variants: 90,
    dns_variants: 88,
    common_crawl: 85,
    appstore: 75,
    software_dirs: 72,
    github: 70,
    hackernews: 68,
    npm_pypi: 65,
    openstreetmap: 62,
    corporate: 60,
    web_keywords: 50,
};

/**
 * Normalizes a URL or hostname into a clean registered root domain,
 * filtering out mega-platforms, social networks, hosting defaults, and marketplaces.
 */
export function extractRootDomain(urlOrHost: string | null | undefined): string | null {
    if (!urlOrHost || typeof urlOrHost !== 'string') return null;
    const raw = urlOrHost.trim();
    if (!raw) return null;

    let hostname = '';
    try {
        const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        const parsed = new URL(withProto);
        hostname = parsed.hostname.toLowerCase();
    } catch {
        hostname = raw.toLowerCase().replace(/^(https?:\/\/)?/, '').split(/[/?#:]/)[0] || '';
    }

    hostname = hostname.replace(/^\*\./, '').replace(/^www\d*\./, '').replace(/\.$/, '');
    if (!hostname || !hostname.includes('.')) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return null;
    if (/[^a-z0-9.-]/.test(hostname)) return null;

    const labels = hostname.split('.').filter(Boolean);
    if (labels.length < 2) return null;

    const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
    let root: string;
    if (MULTI_PART_TLDS.has(lastTwo) && labels.length >= 3) {
        root = `${labels[labels.length - 3]}.${lastTwo}`;
    } else {
        root = lastTwo;
    }

    // Reject wildcard / invalid labels
    const rootFirst = root.split('.')[0];
    if (!rootFirst || rootFirst.length < 2) return null;
    if (rootFirst.startsWith('-') || rootFirst.endsWith('-')) return null;
    if (/[.]\d+$/.test(root)) return null;

    if (BLOCKED_ROOT_DOMAINS.has(hostname) || BLOCKED_ROOT_DOMAINS.has(root)) {
        return null;
    }
    for (const blocked of BLOCKED_ROOT_DOMAINS) {
        if (hostname.endsWith(`.${blocked}`) || root.endsWith(`.${blocked}`)) {
            return null;
        }
    }

    return root;
}

async function fetchJsonWithTimeout<T>(
    url: string,
    timeoutMs = 8000,
    headers: Record<string, string> = {},
): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'DomainLiq-Outbound-Agent/1.0 (+https://domainliq.com)',
                Accept: 'application/json',
                ...headers,
            },
        });
        if (!res.ok) return null;
        return (await res.json()) as T;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchTextWithTimeout(
    url: string,
    timeoutMs = 8000,
    headers: Record<string, string> = {},
): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9',
                ...headers,
            },
        });
        if (!res.ok) return '';
        return await res.text();
    } catch {
        return '';
    } finally {
        clearTimeout(timer);
    }
}

// ---------------------------------------------------------------------------
// Scout 1: Taken TLDs + Hyphenated & Plural/Singular Top-20 TLD Scan
// ---------------------------------------------------------------------------
const TOP_VARIANT_TLDS = [
    'com', 'io', 'ai', 'co', 'net', 'org', 'app', 'dev', 'tech', 'so',
    'us', 'uk', 'de', 'ca', 'au', 'xyz', 'me', 'gg', 'cloud', 'hq',
];

async function scoutTakenTlds(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    await onLog('info', 'taken_tlds', `Scanning registered TLDs (plus hyphen/plural variants) for "${analysis.baseName}"...`);
    const upgradeTargetTlds = new Set(['io', 'co', 'net', 'org', 'app', 'xyz', 'dev', 'tech', 'site', 'online', 'me', 'vc', 'so', 'gg']);
    const isPremiumSellTld = analysis.tld === 'com' || analysis.tld === 'ai';

    const takenTask = checkTakenTlds(analysis.sellDomain);

    // Hyphenated & plural/singular variants across top 20 commercial TLDs
    const altBases: Array<{ label: string; note: string }> = [];
    if (analysis.tokens.length >= 2) {
        const hyphenated = analysis.tokens.join('-');
        if (hyphenated !== analysis.baseName) {
            altBases.push({ label: hyphenated, note: `Hyphenated variant (${hyphenated})` });
        }
    }
    if (analysis.baseName.length >= 4) {
        if (!analysis.baseName.endsWith('s')) {
            altBases.push({ label: `${analysis.baseName}s`, note: `Plural variant (${analysis.baseName}s)` });
        } else if (analysis.baseName.length >= 5) {
            altBases.push({ label: analysis.baseName.slice(0, -1), note: `Singular variant (${analysis.baseName.slice(0, -1)})` });
        }
    }

    const altTask = (async (): Promise<DiscoveredProspect[]> => {
        if (altBases.length === 0) return [];
        const resolver = new dns.Resolver({ timeout: 1200, tries: 1 });
        resolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);

        const queue: Array<{ domain: string; note: string }> = [];
        for (const alt of altBases) {
            for (const ext of TOP_VARIANT_TLDS) {
                const domain = `${alt.label}.${ext}`.toLowerCase();
                if (domain !== analysis.sellDomain) {
                    queue.push({ domain, note: `${alt.note} on .${ext}` });
                }
            }
        }

        const hits: DiscoveredProspect[] = [];
        let idx = 0;
        const workers = Array.from({ length: Math.min(20, queue.length) }, async () => {
            while (idx < queue.length) {
                const item = queue[idx++];
                const active = await checkDomainActiveDns(item.domain, resolver);
                if (active) {
                    hits.push({
                        domainName: item.domain,
                        source: 'dns_variants',
                        sourceNote: item.note,
                        angle: 'workaround_upgrade',
                        baseScore: 66,
                    });
                }
            }
        });
        await Promise.all(workers);
        return hits;
    })();

    const [takenExtensions, altHits] = await Promise.all([takenTask, altTask]);
    const prospects: DiscoveredProspect[] = [];
    for (const ext of takenExtensions) {
        const domainName = `${analysis.baseName}.${ext}`.toLowerCase();
        if (domainName === analysis.sellDomain) continue;
        const isUpgrade = isPremiumSellTld && upgradeTargetTlds.has(ext);
        prospects.push({
            domainName,
            source: 'taken_tlds',
            sourceNote: isUpgrade
                ? `Exact match on .${ext} — prime .${analysis.tld} upgrade candidate`
                : `Exact match registered on .${ext}`,
            angle: isUpgrade ? 'tld_upgrade' : 'brand_protection',
            baseScore: isUpgrade ? 72 : 58,
        });
    }
    prospects.push(...altHits);
    await onLog(
        'success',
        'taken_tlds',
        `Found ${takenExtensions.length} exact TLD matches and ${altHits.length} hyphen/plural variant(s) for "${analysis.baseName}".`,
    );
    return prospects;
}

// ---------------------------------------------------------------------------
// Scout 2: Certificate Transparency (crt.sh) + Common Crawl + DNS Workarounds
// ---------------------------------------------------------------------------
const WORKAROUND_PREFIXES = ['get', 'try', 'use', 'go', 'my', 'hey'];
const WORKAROUND_SUFFIXES = ['hq', 'app', 'ai', 'io', 'labs', 'tech', 'cloud', 'pro', 'co', 'inc', 'dev'];
const WORKAROUND_TLDS = ['com', 'io', 'ai', 'co', 'app', 'dev', 'net', 'org', 'tech', 'so'];

let cachedCcApiUrl: { url: string; expiresAt: number } | null = null;
async function getLatestCommonCrawlApi(): Promise<string | null> {
    if (cachedCcApiUrl && Date.now() < cachedCcApiUrl.expiresAt) {
        return cachedCcApiUrl.url;
    }
    const list = await fetchJsonWithTimeout<Array<{ 'cdx-api'?: string }>>(
        'https://index.commoncrawl.org/collinfo.json',
        5000,
    );
    const apiUrl = Array.isArray(list) ? list[0]?.['cdx-api'] : undefined;
    if (apiUrl && typeof apiUrl === 'string') {
        cachedCcApiUrl = { url: apiUrl, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
        return apiUrl;
    }
    return null;
}

async function checkDomainActiveDns(domain: string, resolver: dns.Resolver): Promise<boolean> {
    try {
        const soa = await new Promise<unknown>((resolve, reject) => {
            resolver.resolveSoa(domain, (err, res) => (err ? reject(err) : resolve(res)));
        });
        if (soa) return true;
    } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === 'ENOTFOUND' || code === 'EADDRNOTAVAIL') return false;
    }
    try {
        const ips = await new Promise<string[]>((resolve, reject) => {
            resolver.resolve4(domain, (err, res) => (err ? reject(err) : resolve(res)));
        });
        return Array.isArray(ips) && ips.length > 0 && !['127.0.53.53', '64.70.19.203'].includes(ips[0]);
    } catch {
        return false;
    }
}

async function scoutCrtAndDnsVariants(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const base = analysis.baseName;
    if (base.length < 3) {
        await onLog('info', 'crt_variants', `Skipping variant scan — base name "${base}" is too short.`);
        return [];
    }

    await onLog('info', 'crt_variants', `Querying crt.sh SSL logs, Common Crawl & 10-TLD prefix/suffix domains for "${base}"...`);
    const found = new Map<string, DiscoveredProspect>();

    // A) crt.sh Certificate Transparency
    const crtTask = (async () => {
        const data = await fetchJsonWithTimeout<Array<{ common_name?: string; name_value?: string }>>(
            `https://crt.sh/?q=%25${encodeURIComponent(base)}%25&output=json`,
            10000,
        );
        if (!Array.isArray(data)) return;

        const maxRootLabelLen = base.length + 14;
        for (const row of data) {
            const candidates = `${row.common_name || ''}\n${row.name_value || ''}`
                .split(/[\r\n,]+/)
                .map(s => s.trim())
                .filter(Boolean);
            for (const c of candidates) {
                const root = extractRootDomain(c);
                if (!root || root === analysis.sellDomain) continue;
                const rootLabel = root.split('.')[0] || '';
                if (!rootLabel.includes(base)) continue;
                if (rootLabel === base) continue; // exact base covered by taken_tlds
                if (rootLabel.length > maxRootLabelLen) continue;
                if (!found.has(root)) {
                    found.set(root, {
                        domainName: root,
                        source: 'crt_variants',
                        sourceUrl: `https://crt.sh/?q=${encodeURIComponent(root)}`,
                        sourceNote: `Found via SSL Certificate Transparency log containing "${base}"`,
                        angle: 'workaround_upgrade',
                        baseScore: 68,
                    });
                }
                if (found.size >= 30) return;
            }
        }
    })();

    // B) Common Crawl Index API (free, no key)
    const ccTask = (async () => {
        const ccApi = await getLatestCommonCrawlApi();
        if (!ccApi) return;
        const text = await fetchTextWithTimeout(
            `${ccApi}?url=*${encodeURIComponent(base)}*&output=json&limit=45&filter=status:200`,
            8000,
            { Accept: 'application/json' },
        );
        if (!text) return;

        const maxRootLabelLen = base.length + 14;
        let added = 0;
        for (const line of text.split(/\r?\n/)) {
            if (!line.trim() || added >= 25) continue;
            try {
                const rec = JSON.parse(line) as { url?: string };
                const root = extractRootDomain(rec.url);
                if (!root || root === analysis.sellDomain) continue;
                const rootLabel = root.split('.')[0] || '';
                if (!rootLabel.includes(base) || rootLabel === base) continue;
                if (rootLabel.length > maxRootLabelLen) continue;
                if (!found.has(root)) {
                    found.set(root, {
                        domainName: root,
                        source: 'common_crawl',
                        sourceUrl: rec.url,
                        sourceNote: `Active site indexed in Common Crawl containing "${base}"`,
                        angle: 'workaround_upgrade',
                        baseScore: 64,
                    });
                    added++;
                }
            } catch {
                /* skip malformed NDJSON line */
            }
        }
    })();

    // C) Parallel DNS probing for common startup prefix/suffix workarounds across 10 TLDs
    const dnsTask = (async () => {
        const resolver = new dns.Resolver({ timeout: 1200, tries: 1 });
        resolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);

        const candidates: Array<{ domain: string; label: string }> = [];
        for (const tld of WORKAROUND_TLDS) {
            for (const p of WORKAROUND_PREFIXES) {
                candidates.push({ domain: `${p}${base}.${tld}`, label: `prefix "${p}-"` });
            }
            for (const s of WORKAROUND_SUFFIXES) {
                if (s === tld) continue; // avoid acmeai.ai style redundancy
                candidates.push({ domain: `${base}${s}.${tld}`, label: `suffix "-${s}"` });
            }
        }

        const unique = candidates.filter(c => c.domain !== analysis.sellDomain);
        const CONCURRENCY = 25;
        let idx = 0;
        const workers = Array.from({ length: Math.min(CONCURRENCY, unique.length) }, async () => {
            while (idx < unique.length) {
                const item = unique[idx++];
                if (found.has(item.domain)) continue;
                const active = await checkDomainActiveDns(item.domain, resolver);
                if (active && !found.has(item.domain)) {
                    found.set(item.domain, {
                        domainName: item.domain,
                        source: 'dns_variants',
                        sourceNote: `Active workaround domain (${item.label})`,
                        angle: 'workaround_upgrade',
                        baseScore: 68,
                    });
                }
            }
        });
        await Promise.all(workers);
    })();

    await Promise.allSettled([crtTask, ccTask, dnsTask]);
    const list = Array.from(found.values());
    await onLog('success', 'crt_variants', `Found ${list.length} SSL/Common Crawl/DNS workaround candidates.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 3: GitHub Repos + Owner Profile Enrichment + npm + PyPI + Crates.io
// ---------------------------------------------------------------------------
async function scoutGithubAndNpm(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const query = analysis.spacedPhrase || analysis.baseName;
    await onLog('info', 'github', `Searching GitHub (with owner profiles), npm, PyPI & Crates.io for "${query}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const ghHeaders: Record<string, string> = { Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN?.trim()) {
        ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
    }

    const ghTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            items?: Array<{
                full_name?: string;
                name?: string;
                description?: string;
                homepage?: string;
                html_url?: string;
                stargazers_count?: number;
                owner?: { login?: string };
            }>;
        }>(
            `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}+in:name,description&sort=stars&per_page=15`,
            8000,
            ghHeaders,
        );
        if (!Array.isArray(data?.items)) return;

        const ownerLogins: string[] = [];
        const ownerToRoot = new Map<string, string>();
        for (const repo of data.items) {
            const login = repo.owner?.login;
            if (login && !ownerLogins.includes(login) && ownerLogins.length < 6) {
                ownerLogins.push(login);
            }
            const root = extractRootDomain(repo.homepage);
            if (!root || root === analysis.sellDomain) continue;
            if (login) ownerToRoot.set(login, root);
            const repoName = (repo.name || '').toLowerCase();
            const isExact = repoName === analysis.baseName || root.split('.')[0] === analysis.baseName;
            const stars = repo.stargazers_count || 0;
            if (!found.has(root)) {
                found.set(root, {
                    domainName: root,
                    source: 'github',
                    sourceUrl: repo.html_url || undefined,
                    sourceNote: `GitHub repo ${repo.full_name} (${stars} stars)`,
                    companyName: repo.name || undefined,
                    companySummary: repo.description ? repo.description.slice(0, 220) : undefined,
                    angle: 'product_match',
                    baseScore: isExact ? 66 : 58,
                });
            }
        }

        // Enrich up to 6 unique repo owner/org profiles for public blog website & email
        await Promise.allSettled(
            ownerLogins.map(async (login) => {
                const profile = await fetchJsonWithTimeout<{
                    name?: string;
                    blog?: string;
                    email?: string;
                    bio?: string;
                    html_url?: string;
                }>(
                    `https://api.github.com/users/${encodeURIComponent(login)}`,
                    5000,
                    ghHeaders,
                );
                if (!profile) return;
                const blogRoot = extractRootDomain(profile.blog);
                const email = typeof profile.email === 'string' && profile.email.includes('@')
                    ? profile.email.trim().toLowerCase()
                    : '';
                const targetRoot = (blogRoot && blogRoot !== analysis.sellDomain)
                    ? blogRoot
                    : ownerToRoot.get(login);
                if (!targetRoot) return;
                const existing = found.get(targetRoot);
                if (existing) {
                    if (email) {
                        existing.discoveredEmails = Array.from(new Set([...(existing.discoveredEmails || []), email]));
                    }
                    if (!existing.companyName && profile.name) existing.companyName = profile.name;
                    if (!existing.companySummary && profile.bio) existing.companySummary = profile.bio.slice(0, 220);
                } else if (blogRoot && blogRoot !== analysis.sellDomain) {
                    found.set(blogRoot, {
                        domainName: blogRoot,
                        source: 'github',
                        sourceUrl: profile.html_url || undefined,
                        sourceNote: `GitHub owner/org "${login}"`,
                        companyName: profile.name || login,
                        companySummary: profile.bio ? profile.bio.slice(0, 220) : undefined,
                        discoveredEmails: email ? [email] : undefined,
                        angle: 'product_match',
                        baseScore: 58,
                    });
                }
            }),
        );
    })();

    const npmTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            objects?: Array<{
                package?: {
                    name?: string;
                    description?: string;
                    links?: { homepage?: string; npm?: string };
                };
            }>;
        }>(
            `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=10`,
            8000,
        );
        if (!Array.isArray(data?.objects)) return;

        for (const obj of data.objects) {
            const pkg = obj.package;
            if (!pkg) continue;
            const root = extractRootDomain(pkg.links?.homepage);
            if (!root || root === analysis.sellDomain) continue;
            const pkgName = (pkg.name || '').toLowerCase();
            const isExact = pkgName === analysis.baseName || root.split('.')[0] === analysis.baseName;
            if (!found.has(root)) {
                found.set(root, {
                    domainName: root,
                    source: 'npm_pypi',
                    sourceUrl: pkg.links?.npm || undefined,
                    sourceNote: `npm package "${pkg.name}"`,
                    companyName: pkg.name || undefined,
                    companySummary: pkg.description ? pkg.description.slice(0, 220) : undefined,
                    angle: 'product_match',
                    baseScore: isExact ? 66 : 58,
                });
            }
        }
    })();

    // Crates.io Rust packages (free, no key)
    const cratesTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            crates?: Array<{
                name?: string;
                description?: string;
                homepage?: string;
                documentation?: string;
            }>;
        }>(
            `https://crates.io/api/v1/crates?q=${encodeURIComponent(query)}&per_page=10`,
            7000,
        );
        if (!Array.isArray(data?.crates)) return;
        for (const crate of data.crates) {
            const root = extractRootDomain(crate.homepage || crate.documentation);
            if (!root || root === analysis.sellDomain || found.has(root)) continue;
            found.set(root, {
                domainName: root,
                source: 'npm_pypi',
                sourceUrl: crate.name ? `https://crates.io/crates/${encodeURIComponent(crate.name)}` : undefined,
                sourceNote: `Rust crate "${crate.name}"`,
                companyName: crate.name || undefined,
                companySummary: crate.description ? crate.description.slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: 58,
            });
        }
    })();

    // PyPI exact/hyphenated package lookup (free, no key)
    const pypiNames = Array.from(new Set([
        analysis.baseName,
        ...(analysis.tokens.length >= 2 ? [analysis.tokens.join('-')] : []),
    ])).filter(n => n.length >= 3);
    const pypiTask = Promise.allSettled(
        pypiNames.map(async (pkgName) => {
            const data = await fetchJsonWithTimeout<{
                info?: {
                    name?: string;
                    summary?: string;
                    home_page?: string;
                    author?: string;
                    author_email?: string;
                    project_url?: string;
                    project_urls?: Record<string, string>;
                };
            }>(
                `https://pypi.org/pypi/${encodeURIComponent(pkgName)}/json`,
                5000,
            );
            const info = data?.info;
            if (!info) return;
            const homepage = info.home_page || info.project_urls?.Homepage || info.project_urls?.homepage || info.project_urls?.Website;
            const root = extractRootDomain(homepage);
            if (!root || root === analysis.sellDomain) return;
            const emailMatch = (info.author_email || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
            const email = emailMatch ? emailMatch[0].toLowerCase() : '';
            if (!found.has(root)) {
                found.set(root, {
                    domainName: root,
                    source: 'npm_pypi',
                    sourceUrl: info.project_url || `https://pypi.org/project/${encodeURIComponent(pkgName)}/`,
                    sourceNote: `PyPI package "${info.name || pkgName}"`,
                    companyName: info.author || info.name || pkgName,
                    companySummary: info.summary ? info.summary.slice(0, 220) : undefined,
                    discoveredEmails: email ? [email] : undefined,
                    angle: 'product_match',
                    baseScore: 62,
                });
            }
        }),
    );

    await Promise.allSettled([ghTask, npmTask, cratesTask, pypiTask]);
    const list = Array.from(found.values());
    await onLog('success', 'github', `Found ${list.length} active project domains from GitHub, npm, PyPI & Crates.io.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 4: Hacker News (Show HN) via Algolia Free API
// ---------------------------------------------------------------------------
async function scoutHackerNews(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const queries = Array.from(new Set([analysis.spacedPhrase, analysis.baseName].filter(q => q && q.length >= 2)));
    await onLog('info', 'hackernews', `Searching Show HN launches for ${queries.map(q => `"${q}"`).join(', ')}...`);
    const found = new Map<string, DiscoveredProspect>();

    await Promise.allSettled(
        queries.map(async (q) => {
            const data = await fetchJsonWithTimeout<{
                hits?: Array<{
                    objectID?: string;
                    title?: string;
                    url?: string;
                    points?: number;
                }>;
            }>(
                `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=show_hn&hitsPerPage=15`,
                8000,
            );
            if (!Array.isArray(data?.hits)) return;

            for (const hit of data.hits) {
                const root = extractRootDomain(hit.url);
                if (!root || root === analysis.sellDomain) continue;
                if (!found.has(root)) {
                    const cleanTitle = (hit.title || '').replace(/^Show HN:\s*/i, '').trim();
                    found.set(root, {
                        domainName: root,
                        source: 'hackernews',
                        sourceUrl: hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : undefined,
                        sourceNote: `Show HN launch (${hit.points || 0} pts)`,
                        companyName: cleanTitle.split(/[–—:-]/)[0]?.trim().slice(0, 60) || undefined,
                        companySummary: cleanTitle.slice(0, 220) || undefined,
                        angle: 'product_match',
                        baseScore: 56,
                    });
                }
            }
        }),
    );

    const list = Array.from(found.values());
    await onLog('success', 'hackernews', `Found ${list.length} startup domains from Hacker News.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 5: Apple App Store (iTunes Search API)
// ---------------------------------------------------------------------------
async function scoutAppStore(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const query = analysis.spacedPhrase || analysis.baseName;
    await onLog('info', 'appstore', `Searching Apple App Store apps for "${query}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const data = await fetchJsonWithTimeout<{
        results?: Array<{
            trackName?: string;
            artistName?: string;
            description?: string;
            sellerUrl?: string;
            trackViewUrl?: string;
        }>;
    }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=software&limit=15`,
        8000,
    );

    if (Array.isArray(data?.results)) {
        for (const app of data.results) {
            const root = extractRootDomain(app.sellerUrl);
            if (!root || root === analysis.sellDomain) continue;
            if (!found.has(root)) {
                found.set(root, {
                    domainName: root,
                    source: 'appstore',
                    sourceUrl: app.trackViewUrl || undefined,
                    sourceNote: `App Store app "${app.trackName}" by ${app.artistName || 'developer'}`,
                    companyName: app.artistName || app.trackName || undefined,
                    companySummary: app.description ? app.description.replace(/\s+/g, ' ').slice(0, 220) : undefined,
                    angle: 'product_match',
                    baseScore: 60,
                });
            }
        }
    }

    const list = Array.from(found.values());
    await onLog('success', 'appstore', `Found ${list.length} developer domains from App Store.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 6: Web Keyword Search (DuckDuckGo HTML / Brave) + Wikidata + GLEIF
// ---------------------------------------------------------------------------
function parseDuckDuckGoResults(html: string): Array<{ url: string; title: string; snippet: string }> {
    const results: Array<{ url: string; title: string; snippet: string }> = [];
    const linkRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRegex.exec(html)) !== null) {
        let href = m[1] || '';
        // DuckDuckGo wraps URLs in //duckduckgo.com/l/?uddg=<encoded>
        const uddgMatch = href.match(/[?&]uddg=([^&]+)/);
        if (uddgMatch) {
            try {
                href = decodeURIComponent(uddgMatch[1]);
            } catch {
                /* keep raw */
            }
        } else if (href.startsWith('//')) {
            href = `https:${href}`;
        }
        const title = (m[2] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        results.push({ url: href, title, snippet: '' });
        if (results.length >= 15) break;
    }
    return results;
}

async function scoutWebAndCorporate(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const queries = (analysis.searchQueries || []).slice(0, 2);
    const phrase = analysis.spacedPhrase || analysis.baseName;
    await onLog('info', 'web_keywords', `Scanning web search, Wikidata & GLEIF corporate registry for "${phrase}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const addWebHit = (url: string | undefined, note: string, name?: string, summary?: string, source: ProspectSource = 'web_keywords') => {
        const root = extractRootDomain(url);
        if (!root || root === analysis.sellDomain || found.has(root)) return;
        const brandInDomain = root.split('.')[0]?.includes(analysis.baseName);
        found.set(root, {
            domainName: root,
            source,
            sourceUrl: url,
            sourceNote: note,
            companyName: name?.slice(0, 70) || undefined,
            companySummary: summary?.slice(0, 220) || undefined,
            angle: brandInDomain ? 'product_match' : 'keyword_match',
            baseScore: brandInDomain ? 62 : 46,
        });
    };

    // A) DuckDuckGo HTML (free, no key)
    const ddgTask = (async () => {
        for (const q of queries) {
            const html = await fetchTextWithTimeout(
                `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
                8000,
            );
            if (!html) continue;
            const hits = parseDuckDuckGoResults(html);
            for (const h of hits) {
                addWebHit(h.url, `Web result for ${q}`, h.title.split(/[|—–-]/)[0]?.trim(), h.title, 'web_keywords');
            }
        }
    })();

    // B) Optional Brave Search API if key present
    const braveKey = (process.env.BRAVE_SEARCH_API_KEY || '').trim();
    const braveTask = braveKey
        ? (async () => {
            for (const q of queries) {
                const data = await fetchJsonWithTimeout<{
                    web?: { results?: Array<{ url?: string; title?: string; description?: string }> };
                }>(
                    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=10`,
                    8000,
                    { 'X-Subscription-Token': braveKey },
                );
                for (const r of data?.web?.results || []) {
                    addWebHit(r.url, `Brave Search match for ${q}`, r.title?.split(/[|—–-]/)[0]?.trim(), r.description, 'web_keywords');
                }
            }
        })()
        : Promise.resolve();

    // C) Wikidata official websites (P856)
    const wikidataTask = (async () => {
        const search = await fetchJsonWithTimeout<{
            search?: Array<{ id?: string; label?: string; description?: string }>;
        }>(
            `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(phrase)}&language=en&format=json&limit=5`,
            7000,
        );
        const ids = (search?.search || []).map(s => s.id).filter(Boolean) as string[];
        if (ids.length === 0) return;

        const entities = await fetchJsonWithTimeout<{
            entities?: Record<string, {
                labels?: { en?: { value?: string } };
                descriptions?: { en?: { value?: string } };
                claims?: { P856?: Array<{ mainsnak?: { datavalue?: { value?: string } } }> };
            }>;
        }>(
            `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=labels|descriptions|claims&languages=en&format=json`,
            7000,
        );
        for (const [id, ent] of Object.entries(entities?.entities || {})) {
            const website = ent.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
            if (!website) continue;
            addWebHit(
                website,
                `Wikidata entity ${id}`,
                ent.labels?.en?.value,
                ent.descriptions?.en?.value,
                'corporate',
            );
        }
    })();

    // D) GLEIF Global LEI Corporate Registry (logs legal entity signals; enriches matched names)
    let gleifMatches: string[] = [];
    const gleifTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            data?: Array<{
                attributes?: {
                    entity?: {
                        legalName?: { name?: string };
                        legalAddress?: { country?: string };
                    };
                };
            }>;
        }>(
            `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(phrase)}&page[size]=5`,
            7000,
        );
        gleifMatches = (data?.data || [])
            .map(item => {
                const name = item.attributes?.entity?.legalName?.name;
                const country = item.attributes?.entity?.legalAddress?.country;
                return name ? `${name}${country ? ` (${country})` : ''}` : '';
            })
            .filter(Boolean);
    })();

    await Promise.allSettled([ddgTask, braveTask, wikidataTask, gleifTask]);

    // Cross-reference GLEIF legal names against already-found prospects
    if (gleifMatches.length > 0) {
        await onLog('info', 'corporate', `GLEIF registry found ${gleifMatches.length} registered legal entit${gleifMatches.length === 1 ? 'y' : 'ies'}: ${gleifMatches.slice(0, 3).join(', ')}`);
        for (const p of found.values()) {
            const label = p.domainName.split('.')[0] || '';
            if (label.length >= 4 && gleifMatches.some(m => m.toLowerCase().replace(/[^a-z0-9]/g, '').includes(label))) {
                p.sourceNote = `${p.sourceNote} · Verified LEI entity`;
                p.baseScore = Math.min(90, p.baseScore + 8);
            }
        }
    }

    const list = Array.from(found.values());
    await onLog('success', 'web_keywords', `Found ${list.length} buyer domains from web & corporate registries.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 7: Software Directories (WordPress.org, Firefox AMO, Reddit Startups)
// ---------------------------------------------------------------------------
async function scoutSoftwareDirectories(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const query = analysis.spacedPhrase || analysis.baseName;
    await onLog('info', 'software_dirs', `Searching WordPress plugins, Firefox add-ons & Reddit startup launches for "${query}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const wpTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            plugins?: Array<{
                name?: string;
                slug?: string;
                homepage?: string;
                short_description?: string;
                active_installs?: number;
            }>;
        }>(
            `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(query)}&request[per_page]=15`,
            7000,
        );
        for (const p of data?.plugins || []) {
            const root = extractRootDomain(p.homepage);
            if (!root || root === analysis.sellDomain || found.has(root)) continue;
            found.set(root, {
                domainName: root,
                source: 'software_dirs',
                sourceUrl: p.slug ? `https://wordpress.org/plugins/${p.slug}/` : undefined,
                sourceNote: `WordPress plugin "${(p.name || p.slug || '').replace(/<[^>]+>/g, '')}" (${p.active_installs || 0} installs)`,
                companyName: (p.name || '').replace(/<[^>]+>/g, '').slice(0, 70) || undefined,
                companySummary: p.short_description ? p.short_description.replace(/<[^>]+>/g, '').slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: 58,
            });
        }
    })();

    const amoTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            results?: Array<{
                name?: Record<string, string>;
                summary?: Record<string, string>;
                url?: string;
                homepage?: { url?: Record<string, string> };
                support_email?: Record<string, string>;
                average_daily_users?: number;
            }>;
        }>(
            `https://addons.mozilla.org/api/v5/addons/search/?q=${encodeURIComponent(query)}&page_size=15`,
            7000,
        );
        const firstVal = (obj?: Record<string, string>) => {
            if (!obj) return '';
            return obj['en-US'] || Object.values(obj)[0] || '';
        };
        for (const addon of data?.results || []) {
            const root = extractRootDomain(firstVal(addon.homepage?.url));
            if (!root || root === analysis.sellDomain || found.has(root)) continue;
            const name = firstVal(addon.name);
            const email = firstVal(addon.support_email).trim().toLowerCase();
            found.set(root, {
                domainName: root,
                source: 'software_dirs',
                sourceUrl: addon.url || undefined,
                sourceNote: `Firefox add-on "${name}" (${addon.average_daily_users || 0} daily users)`,
                companyName: name.slice(0, 70) || undefined,
                companySummary: firstVal(addon.summary).slice(0, 220) || undefined,
                discoveredEmails: email && email.includes('@') ? [email] : undefined,
                angle: 'product_match',
                baseScore: 60,
            });
        }
    })();

    const redditTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            data?: {
                children?: Array<{
                    data?: {
                        title?: string;
                        url?: string;
                        permalink?: string;
                        subreddit?: string;
                    };
                }>;
            };
        }>(
            `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}+subreddit%3ASaaS+OR+subreddit%3ASideProject+OR+subreddit%3Astartups&limit=15&sort=relevance`,
            7000,
            { 'User-Agent': 'DomainLiq-Outbound-Agent/1.0 (+https://domainliq.com)' },
        );
        for (const child of data?.data?.children || []) {
            const post = child.data;
            if (!post?.url) continue;
            const root = extractRootDomain(post.url);
            if (!root || root === analysis.sellDomain || found.has(root)) continue;
            found.set(root, {
                domainName: root,
                source: 'software_dirs',
                sourceUrl: post.permalink ? `https://www.reddit.com${post.permalink}` : undefined,
                sourceNote: `Reddit r/${post.subreddit || 'startups'} launch`,
                companySummary: post.title ? post.title.slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: 56,
            });
        }
    })();

    await Promise.allSettled([wpTask, amoTask, redditTask]);
    const list = Array.from(found.values());
    await onLog('success', 'software_dirs', `Found ${list.length} domains from WordPress.org, Firefox AMO & Reddit.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 8: Local Businesses (OpenStreetMap Overpass) & SEC EDGAR Filings
// ---------------------------------------------------------------------------
async function scoutLocalBusinesses(analysis: DomainAnalysis, onLog: ScoutLogFn): Promise<DiscoveredProspect[]> {
    const phrase = (analysis.spacedPhrase || analysis.baseName).trim();
    if (phrase.length < 4) {
        await onLog('info', 'local_biz', `Skipping OpenStreetMap/SEC scan — phrase "${phrase}" is too short.`);
        return [];
    }

    await onLog('info', 'local_biz', `Querying OpenStreetMap businesses & SEC EDGAR filings for "${phrase}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const osmTask = (async () => {
        const escaped = phrase.replace(/[\\".*+?^${}()|[\]]/g, '\\$&');
        const query = `[out:json][timeout:6];(nwr["name"~"${escaped}",i]["website"];nwr["name"~"${escaped}",i]["contact:website"];);out tags 25;`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'User-Agent': 'DomainLiq-Outbound-Agent/1.0 (+https://domainliq.com)',
                },
                body: `data=${encodeURIComponent(query)}`,
                signal: controller.signal,
            });
            if (!res.ok) return;
            const data = (await res.json()) as {
                elements?: Array<{ tags?: Record<string, string> }>;
            };
            for (const el of data?.elements || []) {
                const tags = el.tags;
                if (!tags) continue;
                const website = tags.website || tags['contact:website'];
                const root = extractRootDomain(website);
                if (!root || root === analysis.sellDomain || found.has(root)) continue;
                const email = (tags.email || tags['contact:email'] || '').trim().toLowerCase();
                found.set(root, {
                    domainName: root,
                    source: 'openstreetmap',
                    sourceUrl: website,
                    sourceNote: `OpenStreetMap business${tags['addr:city'] ? ` (${tags['addr:city']})` : ''}`,
                    companyName: tags.name?.slice(0, 70) || undefined,
                    companySummary: tags.description?.slice(0, 220) || tags.amenity || tags.shop || undefined,
                    discoveredEmails: email && email.includes('@') ? [email] : undefined,
                    angle: 'keyword_match',
                    baseScore: 58,
                });
            }
        } catch {
            /* graceful skip on Overpass load/timeout */
        } finally {
            clearTimeout(timer);
        }
    })();

    let secTotal = 0;
    const secTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            hits?: { total?: { value?: number } };
        }>(
            `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${phrase}"`)}`,
            6000,
            { 'User-Agent': 'DomainLiq-Outbound-Agent/1.0 (support@domainliq.com)' },
        );
        secTotal = Number(data?.hits?.total?.value || 0);
    })();

    await Promise.allSettled([osmTask, secTask]);
    if (secTotal > 0) {
        await onLog('info', 'local_biz', `SEC EDGAR shows ${secTotal.toLocaleString('en-US')} filing(s) mentioning "${phrase}".`);
    }
    const list = Array.from(found.values());
    await onLog('success', 'local_biz', `Found ${list.length} real-world business domains from OpenStreetMap.`);
    return list;
}

// ---------------------------------------------------------------------------
// Orchestrator: Run enabled scopes in parallel, dedupe, score, and cap
// ---------------------------------------------------------------------------
export async function runDiscoveryScouts(
    analysis: DomainAnalysis,
    enabledScopes: string[],
    onLog: ScoutLogFn = () => {},
): Promise<DiscoveredProspect[]> {
    const scopeSet = new Set(
        (enabledScopes && enabledScopes.length > 0 ? enabledScopes : ALL_CAMPAIGN_SCOPES)
            .map(s => s.trim().toLowerCase()),
    );

    const tasks: Array<Promise<DiscoveredProspect[]>> = [];
    if (scopeSet.has('taken_tlds')) tasks.push(scoutTakenTlds(analysis, onLog));
    if (scopeSet.has('crt_variants')) tasks.push(scoutCrtAndDnsVariants(analysis, onLog));
    if (scopeSet.has('github')) tasks.push(scoutGithubAndNpm(analysis, onLog));
    if (scopeSet.has('hackernews')) tasks.push(scoutHackerNews(analysis, onLog));
    if (scopeSet.has('appstore')) tasks.push(scoutAppStore(analysis, onLog));
    if (scopeSet.has('software_dirs')) tasks.push(scoutSoftwareDirectories(analysis, onLog));
    if (scopeSet.has('local_biz')) tasks.push(scoutLocalBusinesses(analysis, onLog));
    if (scopeSet.has('web_keywords')) tasks.push(scoutWebAndCorporate(analysis, onLog));

    const settled = await Promise.allSettled(tasks);
    const merged = new Map<string, { prospect: DiscoveredProspect; scopes: Set<ProspectSource>; notes: Set<string>; emails: Set<string> }>();

    for (const result of settled) {
        if (result.status !== 'fulfilled') {
            await onLog('warning', 'discovery', `One scout failed: ${String(result.reason)}`);
            continue;
        }
        for (const p of result.value) {
            const cleanDomain = p.domainName.trim().toLowerCase();
            if (!cleanDomain || cleanDomain === analysis.sellDomain) continue;

            const existing = merged.get(cleanDomain);
            if (!existing) {
                merged.set(cleanDomain, {
                    prospect: { ...p, domainName: cleanDomain },
                    scopes: new Set([p.source]),
                    notes: new Set(p.sourceNote ? [p.sourceNote] : []),
                    emails: new Set(p.discoveredEmails || []),
                });
            } else {
                existing.scopes.add(p.source);
                if (p.sourceNote) existing.notes.add(p.sourceNote);
                for (const em of p.discoveredEmails || []) existing.emails.add(em);

                // Keep higher-priority source/angle and richest metadata
                if (SOURCE_PRIORITY[p.source] > SOURCE_PRIORITY[existing.prospect.source]) {
                    existing.prospect.source = p.source;
                    existing.prospect.angle = p.angle;
                    existing.prospect.sourceUrl = p.sourceUrl || existing.prospect.sourceUrl;
                }
                if (!existing.prospect.companyName && p.companyName) {
                    existing.prospect.companyName = p.companyName;
                }
                if (!existing.prospect.companySummary && p.companySummary) {
                    existing.prospect.companySummary = p.companySummary;
                }
                existing.prospect.baseScore = Math.max(existing.prospect.baseScore, p.baseScore);
            }
        }
    }

    const finalProspects: DiscoveredProspect[] = [];
    for (const entry of merged.values()) {
        const multiScopeBonus = entry.scopes.size >= 2 ? 10 : 0;
        finalProspects.push({
            ...entry.prospect,
            sourceNote: Array.from(entry.notes).slice(0, 3).join(' · ').slice(0, 280),
            discoveredEmails: Array.from(entry.emails),
            baseScore: Math.min(95, entry.prospect.baseScore + multiScopeBonus),
        });
    }

    finalProspects.sort((a, b) => b.baseScore - a.baseScore);
    return finalProspects.slice(0, MAX_CAMPAIGN_PROSPECTS);
}
