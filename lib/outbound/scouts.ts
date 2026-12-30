import dns from 'dns';
import { checkTakenTlds } from '@/lib/tld-checker';
import type { DomainAnalysis } from '@/lib/outbound/analyzer';

export type ProspectSource =
    | 'taken_tlds'
    | 'crt_variants'
    | 'dns_variants'
    | 'common_crawl'
    | 'urlscan'
    | 'wayback'
    | 'github'
    | 'hackernews'
    | 'yc_startups'
    | 'npm_pypi'
    | 'appstore'
    | 'podcasts'
    | 'software_dirs'
    | 'openstreetmap'
    | 'sec_form_d'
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

export interface DiscoveryScoutOptions {
    round?: number;
    excludeDomains?: Set<string>;
    extraQueries?: string[];
    extraKeywords?: string[];
}

interface ScoutContext {
    round: number;
    excluded: Set<string>;
    extraQueries: string[];
    extraKeywords: string[];
}

function getCleanKeywordSlug(raw: string | undefined): string {
    if (!raw) return '';
    return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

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
    // Package, extension & blog hosts
    'packagist.org', 'nuget.org', 'visualstudio.com', 'dev.to', 'hashnode.dev',
    'hashnode.com', 'urlscan.io', 'sec.gov',
    // Podcast hosting platforms
    'anchor.fm', 'buzzsprout.com', 'libsyn.com', 'podbean.com', 'megaphone.fm',
    'simplecast.com', 'transistor.fm', 'spreaker.com', 'captivate.fm', 'acast.com',
    'omny.fm', 'soundcloud.com', 'spotify.com', 'audioboom.com', 'blubrry.com',
    'castos.com', 'fireside.fm', 'pinecast.com', 'redcircle.com', 'rss.com',
    'feedburner.com', 'art19.com', 'podomatic.com', 'zencast.fm', 'podigee.io',
    'pod.co', 'stitcher.com', 'iheart.com', 'tunein.com', 'overcast.fm', 'pocketcasts.com',
    // Press / news aggregators
    'techcrunch.com', 'theverge.com', 'wired.com', 'forbes.com', 'bloomberg.com', 'reuters.com',
    'wsj.com', 'nytimes.com', 'bbc.com', 'bbc.co.uk', 'cnn.com', 'theguardian.com',
    'arstechnica.com', 'engadget.com', 'mashable.com', 'venturebeat.com', 'businessinsider.com',
    'cnbc.com', 'npr.org', 'axios.com', 'zdnet.com', 'cnet.com', 'pcmag.com',
    'example.com', 'example.org', 'example.net', 'localhost', 'invalid',
]);

const OUTBOUND_USER_AGENT = 'OutboundIng-Discovery/1.0 (+https://outbound.ing; support@outbound.ing)';

const SOURCE_PRIORITY: Record<ProspectSource, number> = {
    taken_tlds: 100,
    crt_variants: 90,
    dns_variants: 88,
    urlscan: 87,
    common_crawl: 85,
    wayback: 82,
    yc_startups: 78,
    appstore: 75,
    sec_form_d: 74,
    software_dirs: 72,
    github: 70,
    hackernews: 68,
    npm_pypi: 65,
    podcasts: 63,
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
                'User-Agent': OUTBOUND_USER_AGENT,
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

async function scoutTakenTlds(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    // Round 2+: exact TLD matches were already scanned in Round 1; probe synonym compound variants instead
    if (ctx.round >= 2) {
        const rawSyns = [...ctx.extraKeywords, ...(analysis.synonyms || [])]
            .map(s => s.trim().toLowerCase())
            .filter(s => /^[a-z0-9]{3,14}$/.test(s) && s !== analysis.baseName);
        const uniqueSyns = Array.from(new Set(rawSyns)).slice(0, 3);
        if (uniqueSyns.length === 0) {
            await onLog('info', 'taken_tlds', `Round ${ctx.round}: skipping exact TLD scan (already completed in Round 1).`);
            return [];
        }

        await onLog('info', 'taken_tlds', `Round ${ctx.round}: scanning synonym compound domains (${uniqueSyns.join(', ')})...`);
        const synTlds = ['com', 'io', 'ai', 'co', 'app', 'dev', 'net'];
        const firstTok = analysis.tokens[0] || '';
        const lastTok = analysis.tokens.length >= 2 ? analysis.tokens[analysis.tokens.length - 1] : '';
        const labelSet = new Map<string, string>();

        for (const syn of uniqueSyns) {
            if (analysis.tokens.length >= 2 && firstTok.length >= 3 && lastTok.length >= 3) {
                labelSet.set(`${firstTok}${syn}`, `Synonym variant (${firstTok} + ${syn})`);
                labelSet.set(`${syn}${lastTok}`, `Synonym variant (${syn} + ${lastTok})`);
            } else {
                labelSet.set(`${syn}`, `Synonym exact-match (${syn})`);
                if (analysis.baseName.length <= 10) {
                    labelSet.set(`${analysis.baseName}${syn}`, `Compound variant (${analysis.baseName} + ${syn})`);
                    labelSet.set(`${syn}${analysis.baseName}`, `Compound variant (${syn} + ${analysis.baseName})`);
                }
            }
        }

        const queue: Array<{ domain: string; note: string }> = [];
        for (const [label, note] of labelSet.entries()) {
            for (const ext of synTlds) {
                const domain = `${label}.${ext}`.toLowerCase();
                if (domain !== analysis.sellDomain && !ctx.excluded.has(domain)) {
                    queue.push({ domain, note: `${note} on .${ext}` });
                }
            }
        }

        const resolver = new dns.Resolver({ timeout: 1200, tries: 1 });
        resolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);
        const hits: DiscoveredProspect[] = [];
        let idx = 0;
        const workers = Array.from({ length: Math.min(20, queue.length) }, async () => {
            while (idx < queue.length) {
                const item = queue[idx++];
                const active = await checkDomainActiveDns(item.domain, resolver);
                if (active && !ctx.excluded.has(item.domain)) {
                    hits.push({
                        domainName: item.domain,
                        source: 'dns_variants',
                        sourceNote: item.note,
                        angle: 'workaround_upgrade',
                        baseScore: 62,
                    });
                }
            }
        });
        await Promise.all(workers);
        await onLog('success', 'taken_tlds', `Round ${ctx.round}: found ${hits.length} new synonym/compound variant domain(s).`);
        return hits;
    }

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
                if (domain !== analysis.sellDomain && !ctx.excluded.has(domain)) {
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
                if (active && !ctx.excluded.has(item.domain)) {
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
        if (domainName === analysis.sellDomain || ctx.excluded.has(domainName)) continue;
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

const WORKAROUND_PREFIXES_WAVE2 = ['the', 'hello', 'join', 'meet', 'team', 'open', 'real', 'one', 'pro', 'with'];
const WORKAROUND_SUFFIXES_WAVE2 = ['now', 'hub', 'ly', 'ify', 'box', 'kit', 'works', 'studio', 'group', 'online', 'digital', 'systems'];

async function scoutCrtAndDnsVariants(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const base = analysis.baseName;
    if (base.length < 3) {
        await onLog('info', 'crt_variants', `Skipping variant scan — base name "${base}" is too short.`);
        return [];
    }

    const kwSlug = getCleanKeywordSlug(ctx.extraKeywords[0] || analysis.synonyms?.[0]);
    await onLog('info', 'crt_variants', `Round ${ctx.round}: querying crt.sh SSL logs, Common Crawl, URLScan.io, Wayback CDX & Wave-${ctx.round} DNS workarounds for "${base}"...`);
    const found = new Map<string, DiscoveredProspect>();

    // A) crt.sh Certificate Transparency
    const crtTask = (async () => {
        const crtTerm = ctx.round >= 2 && kwSlug.length >= 4 && kwSlug !== base ? kwSlug : base;
        const data = await fetchJsonWithTimeout<Array<{ common_name?: string; name_value?: string }>>(
            `https://crt.sh/?q=%25${encodeURIComponent(crtTerm)}%25&output=json`,
            10000,
        );
        if (!Array.isArray(data)) return;

        const maxRootLabelLen = crtTerm.length + 14;
        for (const row of data) {
            const candidates = `${row.common_name || ''}\n${row.name_value || ''}`
                .split(/[\r\n,]+/)
                .map(s => s.trim())
                .filter(Boolean);
            for (const c of candidates) {
                const root = extractRootDomain(c);
                if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
                const rootLabel = root.split('.')[0] || '';
                if (!rootLabel.includes(crtTerm)) continue;
                if (crtTerm === base && rootLabel === base) continue; // exact base covered by taken_tlds
                if (rootLabel.length > maxRootLabelLen) continue;
                if (!found.has(root)) {
                    found.set(root, {
                        domainName: root,
                        source: 'crt_variants',
                        sourceUrl: `https://crt.sh/?q=${encodeURIComponent(root)}`,
                        sourceNote: `Found via SSL Certificate Transparency log containing "${crtTerm}"`,
                        angle: 'workaround_upgrade',
                        baseScore: crtTerm === base ? 68 : 60,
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
        const ccPage = Math.max(0, ctx.round - 1);
        const text = await fetchTextWithTimeout(
            `${ccApi}?url=*${encodeURIComponent(base)}*&output=json&limit=45&page=${ccPage}&filter=status:200`,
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
                if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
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

    // C) URLScan.io public search (free, no key)
    const urlscanTask = (async () => {
        if (base.length < 4) return;
        const size = ctx.round >= 2 ? 60 : 30;
        const scanTerms: Array<{ term: string; size: number; score: number }> = [
            { term: base, size, score: 70 },
        ];
        if (ctx.round >= 2 && kwSlug.length >= 4 && kwSlug !== base) {
            scanTerms.push({ term: kwSlug, size: 25, score: 62 });
        }

        await Promise.allSettled(
            scanTerms.map(async ({ term, size: reqSize, score }) => {
                const data = await fetchJsonWithTimeout<{
                    results?: Array<{
                        page?: { domain?: string; url?: string; title?: string };
                        task?: { url?: string };
                    }>;
                }>(
                    `https://urlscan.io/api/v1/search/?q=${encodeURIComponent(`page.domain:*${term}*`)}&size=${reqSize}`,
                    8000,
                );
                if (!Array.isArray(data?.results)) return;

                const maxRootLabelLen = term.length + 14;
                let added = 0;
                for (const item of data.results) {
                    if (added >= 25) break;
                    const rawUrl = item.page?.url || item.task?.url;
                    const root = extractRootDomain(item.page?.domain || rawUrl);
                    if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
                    const rootLabel = root.split('.')[0] || '';
                    if (!rootLabel.includes(term) || (term === base && rootLabel === base)) continue;
                    if (rootLabel.length > maxRootLabelLen) continue;
                    if (!found.has(root)) {
                        found.set(root, {
                            domainName: root,
                            source: 'urlscan',
                            sourceUrl: rawUrl,
                            sourceNote: `Live site on URLScan.io containing "${term}"`,
                            companySummary: item.page?.title?.replace(/\s+/g, ' ').trim().slice(0, 220) || undefined,
                            angle: 'workaround_upgrade',
                            baseScore: score,
                        });
                        added++;
                    }
                }
            }),
        );
    })();

    // D) Wayback Machine CDX API (free, no key)
    const waybackTask = (async () => {
        const wbTerm = ctx.round >= 2 && kwSlug.length >= 4 && kwSlug !== base ? kwSlug : base;
        if (wbTerm.length < 4) return;
        const data = await fetchJsonWithTimeout<string[][]>(
            `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(`${wbTerm}*`)}&output=json&fl=original&collapse=urlkey&limit=40&filter=statuscode:200`,
            8000,
        );
        if (!Array.isArray(data) || data.length <= 1) return;

        const maxRootLabelLen = wbTerm.length + 14;
        let added = 0;
        for (let i = 1; i < data.length && added < 20; i++) {
            const origUrl = data[i]?.[0];
            if (!origUrl) continue;
            const root = extractRootDomain(origUrl);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
            const rootLabel = root.split('.')[0] || '';
            if (!rootLabel.includes(wbTerm) || (wbTerm === base && rootLabel === base)) continue;
            if (rootLabel.length > maxRootLabelLen) continue;
            if (!found.has(root)) {
                found.set(root, {
                    domainName: root,
                    source: 'wayback',
                    sourceUrl: origUrl,
                    sourceNote: `Archived active site in Wayback Machine containing "${wbTerm}"`,
                    angle: 'workaround_upgrade',
                    baseScore: wbTerm === base ? 63 : 58,
                });
                added++;
            }
        }
    })();

    // E) Parallel DNS probing — wave changes by round so Round 2+ tests fresh domains
    const dnsTask = (async () => {
        const resolver = new dns.Resolver({ timeout: 1200, tries: 1 });
        resolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);

        const candidates: Array<{ domain: string; label: string }> = [];
        if (ctx.round === 1) {
            for (const tld of WORKAROUND_TLDS) {
                for (const p of WORKAROUND_PREFIXES) {
                    candidates.push({ domain: `${p}${base}.${tld}`, label: `prefix "${p}-"` });
                }
                for (const s of WORKAROUND_SUFFIXES) {
                    if (s === tld) continue; // avoid acmeai.ai style redundancy
                    candidates.push({ domain: `${base}${s}.${tld}`, label: `suffix "-${s}"` });
                }
            }
        } else if (ctx.round === 2) {
            for (const tld of WORKAROUND_TLDS) {
                for (const p of WORKAROUND_PREFIXES_WAVE2) {
                    candidates.push({ domain: `${p}${base}.${tld}`, label: `wave-2 prefix "${p}-"` });
                }
                for (const s of WORKAROUND_SUFFIXES_WAVE2) {
                    if (s === tld) continue;
                    candidates.push({ domain: `${base}${s}.${tld}`, label: `wave-2 suffix "-${s}"` });
                }
            }
        } else {
            const wave3Tlds = ['com', 'io', 'ai', 'co', 'app'];
            if (analysis.tokens.length >= 2) {
                const reversed = `${analysis.tokens[1]}${analysis.tokens[0]}`;
                for (const tld of wave3Tlds) {
                    candidates.push({ domain: `${reversed}.${tld}`, label: `reversed tokens "${reversed}"` });
                }
            }
            const syns = Array.from(new Set([...ctx.extraKeywords, ...(analysis.synonyms || [])]))
                .map(s => getCleanKeywordSlug(s))
                .filter(s => s.length >= 3 && s.length <= 12 && s !== base)
                .slice(0, 3);
            for (const syn of syns) {
                for (const tld of wave3Tlds) {
                    candidates.push({ domain: `${syn}${base}.${tld}`, label: `synonym prefix "${syn}-"` });
                    candidates.push({ domain: `${base}${syn}.${tld}`, label: `synonym suffix "-${syn}"` });
                }
            }
        }

        const unique = candidates.filter(c => c.domain !== analysis.sellDomain && !ctx.excluded.has(c.domain));
        const CONCURRENCY = 25;
        let idx = 0;
        const workers = Array.from({ length: Math.min(CONCURRENCY, unique.length) }, async () => {
            while (idx < unique.length) {
                const item = unique[idx++];
                if (found.has(item.domain) || ctx.excluded.has(item.domain)) continue;
                const active = await checkDomainActiveDns(item.domain, resolver);
                if (active && !found.has(item.domain) && !ctx.excluded.has(item.domain)) {
                    found.set(item.domain, {
                        domainName: item.domain,
                        source: 'dns_variants',
                        sourceNote: `Active workaround domain (${item.label})`,
                        angle: 'workaround_upgrade',
                        baseScore: ctx.round === 1 ? 68 : 64,
                    });
                }
            }
        });
        await Promise.all(workers);
    })();

    await Promise.allSettled([crtTask, ccTask, urlscanTask, waybackTask, dnsTask]);
    const list = Array.from(found.values());
    await onLog('success', 'crt_variants', `Round ${ctx.round}: found ${list.length} new SSL/Common Crawl/URLScan/Wayback/DNS workaround candidates.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 3: GitHub Repos + Owner Profile Enrichment + npm + PyPI + Crates.io
// ---------------------------------------------------------------------------
async function scoutGithubAndNpm(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const query = analysis.spacedPhrase || analysis.baseName;
    const roundQuery =
        ctx.round >= 2 && ctx.extraKeywords.length > 0
            ? ctx.extraKeywords[(ctx.round - 2) % ctx.extraKeywords.length]
            : query;
    const pkgQuery = ctx.round >= 2 ? roundQuery : query;
    await onLog('info', 'github', `Round ${ctx.round}: searching GitHub, npm, PyPI, Crates.io, RubyGems & NuGet for "${query}"${roundQuery !== query ? ` + "${roundQuery}"` : ''}...`);
    const found = new Map<string, DiscoveredProspect>();

    const ghHeaders: Record<string, string> = { Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN?.trim()) {
        ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
    }

    const fetchGhRepos = async (searchTerm: string, page: number) => {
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
            `https://api.github.com/search/repositories?q=${encodeURIComponent(searchTerm)}+in:name,description&sort=stars&per_page=15&page=${page}`,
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
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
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
                const targetRoot = (blogRoot && blogRoot !== analysis.sellDomain && !ctx.excluded.has(blogRoot))
                    ? blogRoot
                    : ownerToRoot.get(login);
                if (!targetRoot || ctx.excluded.has(targetRoot)) return;
                const existing = found.get(targetRoot);
                if (existing) {
                    if (email) {
                        existing.discoveredEmails = Array.from(new Set([...(existing.discoveredEmails || []), email]));
                    }
                    if (!existing.companyName && profile.name) existing.companyName = profile.name;
                    if (!existing.companySummary && profile.bio) existing.companySummary = profile.bio.slice(0, 220);
                } else if (blogRoot && blogRoot !== analysis.sellDomain && !ctx.excluded.has(blogRoot)) {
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
    };

    const ghTask = Promise.allSettled([
        fetchGhRepos(query, ctx.round),
        ...(ctx.round >= 2 && roundQuery !== query ? [fetchGhRepos(roundQuery, 1)] : []),
    ]);

    const npmTask = (async () => {
        const npmFrom = (ctx.round - 1) * 10;
        const npmUrls = [
            `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=10&from=${npmFrom}`,
            ...(ctx.round >= 2 && roundQuery !== query
                ? [`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(roundQuery)}&size=10&from=0`]
                : []),
        ];
        await Promise.allSettled(
            npmUrls.map(async (url) => {
                const data = await fetchJsonWithTimeout<{
                    objects?: Array<{
                        package?: {
                            name?: string;
                            description?: string;
                            links?: { homepage?: string; npm?: string };
                        };
                    }>;
                }>(url, 8000);
                if (!Array.isArray(data?.objects)) return;

                for (const obj of data.objects) {
                    const pkg = obj.package;
                    if (!pkg) continue;
                    const root = extractRootDomain(pkg.links?.homepage);
                    if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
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
            }),
        );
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
            `https://crates.io/api/v1/crates?q=${encodeURIComponent(pkgQuery)}&per_page=10&page=${ctx.round}`,
            7000,
        );
        if (!Array.isArray(data?.crates)) return;
        for (const crate of data.crates) {
            const root = extractRootDomain(crate.homepage || crate.documentation);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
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
    const pypiNames = ctx.round === 1
        ? Array.from(new Set([
            analysis.baseName,
            ...(analysis.tokens.length >= 2 ? [analysis.tokens.join('-')] : []),
        ])).filter(n => n.length >= 3)
        : Array.from(new Set([...ctx.extraKeywords, ...(analysis.synonyms || [])]))
            .map(s => s.toLowerCase().replace(/[^a-z0-9-]/g, ''))
            .filter(n => n.length >= 3 && n !== analysis.baseName)
            .slice(0, 4);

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
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) return;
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

    // RubyGems packages (free, no key)
    const rubyGemsTask = (async () => {
        const data = await fetchJsonWithTimeout<Array<{
            name?: string;
            info?: string;
            homepage_uri?: string;
            documentation_uri?: string;
            project_uri?: string;
        }>>(
            `https://rubygems.org/api/v1/search.json?query=${encodeURIComponent(pkgQuery)}&page=${ctx.round}`,
            7000,
        );
        if (!Array.isArray(data)) return;
        for (const gem of data.slice(0, 12)) {
            const root = extractRootDomain(gem.homepage_uri || gem.documentation_uri);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
            const gemName = (gem.name || '').toLowerCase();
            const isExact = gemName === analysis.baseName || root.split('.')[0] === analysis.baseName;
            found.set(root, {
                domainName: root,
                source: 'npm_pypi',
                sourceUrl: gem.project_uri || (gem.name ? `https://rubygems.org/gems/${encodeURIComponent(gem.name)}` : undefined),
                sourceNote: `RubyGem "${gem.name}"`,
                companyName: gem.name || undefined,
                companySummary: gem.info ? gem.info.replace(/\s+/g, ' ').trim().slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: isExact ? 65 : 58,
            });
        }
    })();

    // NuGet .NET packages (free, no key)
    const nugetTask = (async () => {
        const nugetSkip = (ctx.round - 1) * 10;
        const data = await fetchJsonWithTimeout<{
            data?: Array<{
                id?: string;
                title?: string;
                description?: string;
                projectUrl?: string;
                authors?: string[];
            }>;
        }>(
            `https://azuresearch-usnc.nuget.org/query?q=${encodeURIComponent(pkgQuery)}&take=10&skip=${nugetSkip}`,
            7000,
        );
        if (!Array.isArray(data?.data)) return;
        for (const pkg of data.data) {
            const root = extractRootDomain(pkg.projectUrl);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
            const pkgId = (pkg.id || '').toLowerCase();
            const isExact = pkgId === analysis.baseName || root.split('.')[0] === analysis.baseName;
            found.set(root, {
                domainName: root,
                source: 'npm_pypi',
                sourceUrl: pkg.id ? `https://www.nuget.org/packages/${encodeURIComponent(pkg.id)}` : undefined,
                sourceNote: `NuGet package "${pkg.id}"`,
                companyName: (Array.isArray(pkg.authors) && pkg.authors[0]) || pkg.title || pkg.id || undefined,
                companySummary: pkg.description ? pkg.description.replace(/\s+/g, ' ').trim().slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: isExact ? 65 : 58,
            });
        }
    })();

    await Promise.allSettled([ghTask, npmTask, cratesTask, pypiTask, rubyGemsTask, nugetTask]);
    const list = Array.from(found.values());
    await onLog('success', 'github', `Round ${ctx.round}: found ${list.length} new project domains from GitHub, npm, PyPI, Crates.io, RubyGems & NuGet.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 4: Hacker News (Show HN + Stories) & Y Combinator Startups Directory
// ---------------------------------------------------------------------------
interface YcCompanySlim {
    name: string;
    slug: string;
    website: string;
    rootDomain: string;
    oneLiner: string;
    batch: string;
    status: string;
    nameNorm: string;
    searchBlob: string;
}

let cachedYcCompanies: { data: YcCompanySlim[]; expiresAt: number } | null = null;
let ycFetchInFlight: Promise<YcCompanySlim[]> | null = null;

async function getYcCompanies(): Promise<YcCompanySlim[]> {
    if (cachedYcCompanies && Date.now() < cachedYcCompanies.expiresAt) {
        return cachedYcCompanies.data;
    }
    if (ycFetchInFlight) return ycFetchInFlight;

    ycFetchInFlight = (async () => {
        try {
            const raw = await fetchJsonWithTimeout<Array<{
                name?: string;
                slug?: string;
                website?: string;
                one_liner?: string;
                long_description?: string;
                batch?: string;
                status?: string;
                industries?: string[];
            }>>(
                'https://yc-oss.github.io/api/companies/all.json',
                10000,
            );
            if (!Array.isArray(raw)) return [];

            const slim: YcCompanySlim[] = [];
            for (const c of raw) {
                const status = (c.status || '').trim();
                if (status.toLowerCase() === 'inactive') continue;
                const rootDomain = extractRootDomain(c.website);
                if (!rootDomain) continue;
                const name = (c.name || '').trim();
                const slug = (c.slug || '').trim();
                const oneLiner = (c.one_liner || '').replace(/\s+/g, ' ').trim();
                const nameNorm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
                const searchBlob = `${name} ${oneLiner} ${Array.isArray(c.industries) ? c.industries.join(' ') : ''}`.toLowerCase();
                slim.push({
                    name,
                    slug,
                    website: c.website || '',
                    rootDomain,
                    oneLiner,
                    batch: (c.batch || '').trim(),
                    status: status || 'Active',
                    nameNorm,
                    searchBlob,
                });
            }
            cachedYcCompanies = { data: slim, expiresAt: Date.now() + 12 * 60 * 60 * 1000 };
            return slim;
        } finally {
            ycFetchInFlight = null;
        }
    })();

    return ycFetchInFlight;
}

async function scoutHackerNews(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const baseQueries = Array.from(new Set([analysis.spacedPhrase, analysis.baseName].filter(q => q && q.length >= 2)));
    const kwQuery = ctx.round >= 2 ? ctx.extraKeywords[0] : undefined;
    const queries = Array.from(new Set([
        ...baseQueries,
        ...(kwQuery && kwQuery.length >= 3 ? [kwQuery] : []),
    ]));
    await onLog('info', 'hackernews', `Round ${ctx.round}: searching HN launches/stories & Y Combinator startups for ${queries.map(q => `"${q}"`).join(', ')}...`);
    const found = new Map<string, DiscoveredProspect>();

    const hnPage = Math.max(0, ctx.round - 1);
    const showHnTask = Promise.allSettled(
        queries.map(async (q) => {
            const page = kwQuery && q === kwQuery ? 0 : hnPage;
            const data = await fetchJsonWithTimeout<{
                hits?: Array<{
                    objectID?: string;
                    title?: string;
                    url?: string;
                    points?: number;
                }>;
            }>(
                `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=show_hn&hitsPerPage=15&page=${page}`,
                8000,
            );
            if (!Array.isArray(data?.hits)) return;

            for (const hit of data.hits) {
                const root = extractRootDomain(hit.url);
                if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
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

    const hnStoryTask = (async () => {
        const storyQueries: Array<{ q: string; page: number }> = [];
        if (baseQueries[0]) storyQueries.push({ q: baseQueries[0], page: hnPage });
        if (kwQuery && kwQuery.length >= 3 && kwQuery !== baseQueries[0]) {
            storyQueries.push({ q: kwQuery, page: 0 });
        }
        await Promise.allSettled(
            storyQueries.map(async ({ q, page }) => {
                const data = await fetchJsonWithTimeout<{
                    hits?: Array<{
                        objectID?: string;
                        title?: string;
                        url?: string;
                        points?: number;
                    }>;
                }>(
                    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=points%3E5&hitsPerPage=15&page=${page}`,
                    8000,
                );
                if (!Array.isArray(data?.hits)) return;

                for (const hit of data.hits) {
                    const root = extractRootDomain(hit.url);
                    if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
                    const cleanTitle = (hit.title || '').trim();
                    found.set(root, {
                        domainName: root,
                        source: 'hackernews',
                        sourceUrl: hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : undefined,
                        sourceNote: `HN launch/story (${hit.points || 0} pts)`,
                        companyName: cleanTitle.split(/[–—:-]/)[0]?.trim().slice(0, 60) || undefined,
                        companySummary: cleanTitle.slice(0, 220) || undefined,
                        angle: 'product_match',
                        baseScore: 55,
                    });
                }
            }),
        );
    })();

    const ycTask = (async () => {
        const companies = await getYcCompanies();
        if (companies.length === 0) return;

        const base = analysis.baseName.toLowerCase();
        const phraseLower = (analysis.spacedPhrase || analysis.baseName).toLowerCase().trim();
        const sigTokens = analysis.tokens.map(t => t.toLowerCase()).filter(t => t.length >= 3);
        const adjacentTerms = ctx.round >= 2
            ? Array.from(new Set([
                ...ctx.extraKeywords,
                ...(analysis.synonyms || []),
                ...(analysis.industry || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['brand', 'digital', 'commercial', 'short', 'acronym', 'tech', 'technology'].includes(w)),
            ].map(t => t.trim().toLowerCase()).filter(t => t.length >= 3)))
            : [];

        const matches: Array<{ company: YcCompanySlim; score: number; angle: ProspectAngle }> = [];
        for (const c of companies) {
            if (c.rootDomain === analysis.sellDomain || ctx.excluded.has(c.rootDomain)) continue;
            const rootLabel = c.rootDomain.split('.')[0] || '';
            const isExactOrBrand =
                c.nameNorm === base ||
                rootLabel === base ||
                (base.length >= 4 && (c.nameNorm.includes(base) || rootLabel.includes(base)));
            if (isExactOrBrand) {
                matches.push({ company: c, score: 76, angle: 'product_match' });
                continue;
            }
            const isPhraseMatch = phraseLower.length >= 4 && c.searchBlob.includes(phraseLower);
            const isTokenMatch = sigTokens.length >= 2 && sigTokens.every(tok => c.searchBlob.includes(tok));
            if (isPhraseMatch || isTokenMatch) {
                matches.push({ company: c, score: 65, angle: 'keyword_match' });
                continue;
            }
            if (ctx.round >= 2 && adjacentTerms.length > 0 && adjacentTerms.some(term => c.searchBlob.includes(term))) {
                matches.push({ company: c, score: 62, angle: 'keyword_match' });
            }
        }

        matches.sort((a, b) => b.score - a.score);
        for (const m of matches.slice(0, 15)) {
            const c = m.company;
            if (found.has(c.rootDomain) || ctx.excluded.has(c.rootDomain)) continue;
            found.set(c.rootDomain, {
                domainName: c.rootDomain,
                source: 'yc_startups',
                sourceUrl: c.slug ? `https://www.ycombinator.com/companies/${encodeURIComponent(c.slug)}` : undefined,
                sourceNote: `YC ${c.batch || 'funded'} startup (${c.status || 'Active'})`,
                companyName: c.name || undefined,
                companySummary: c.oneLiner ? c.oneLiner.slice(0, 220) : undefined,
                angle: m.angle,
                baseScore: m.score,
            });
        }
    })();

    await Promise.allSettled([showHnTask, hnStoryTask, ycTask]);

    const list = Array.from(found.values());
    await onLog('success', 'hackernews', `Round ${ctx.round}: found ${list.length} new startup domains from Hacker News & Y Combinator.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 5: Apple App Store & Podcasts (iTunes Search API)
// ---------------------------------------------------------------------------
async function scoutAppStore(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const query = analysis.spacedPhrase || analysis.baseName;
    const kwQuery = ctx.round >= 2 ? ctx.extraKeywords[0] : undefined;
    const appQueries: Array<{ term: string; offset: number }> = [
        { term: query, offset: (ctx.round - 1) * 15 },
        ...(kwQuery && kwQuery.length >= 3 && kwQuery !== query ? [{ term: kwQuery, offset: 0 }] : []),
    ];
    await onLog('info', 'appstore', `Round ${ctx.round}: searching Apple App Store apps & Podcasts for "${query}"${kwQuery ? ` + "${kwQuery}"` : ''}...`);
    const found = new Map<string, DiscoveredProspect>();

    const appsTask = Promise.allSettled(
        appQueries.map(async ({ term, offset }) => {
            const data = await fetchJsonWithTimeout<{
                results?: Array<{
                    trackName?: string;
                    artistName?: string;
                    description?: string;
                    sellerUrl?: string;
                    trackViewUrl?: string;
                }>;
            }>(
                `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&limit=15&offset=${offset}`,
                8000,
            );

            if (Array.isArray(data?.results)) {
                for (const app of data.results) {
                    const root = extractRootDomain(app.sellerUrl);
                    if (!root || root === analysis.sellDomain || ctx.excluded.has(root)) continue;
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
        }),
    );

    const podcastsTask = Promise.allSettled(
        appQueries.map(async ({ term, offset }) => {
            const data = await fetchJsonWithTimeout<{
                results?: Array<{
                    collectionName?: string;
                    trackName?: string;
                    artistName?: string;
                    feedUrl?: string;
                    collectionViewUrl?: string;
                    trackViewUrl?: string;
                    primaryGenreName?: string;
                }>;
            }>(
                `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=podcast&limit=12&offset=${offset}`,
                8000,
            );

            if (Array.isArray(data?.results)) {
                for (const pod of data.results) {
                    const root = extractRootDomain(pod.feedUrl);
                    if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
                    const title = pod.collectionName || pod.trackName;
                    found.set(root, {
                        domainName: root,
                        source: 'podcasts',
                        sourceUrl: pod.collectionViewUrl || pod.trackViewUrl || undefined,
                        sourceNote: `Apple Podcast "${title}" by ${pod.artistName || 'creator'}`,
                        companyName: pod.artistName || title || undefined,
                        companySummary: pod.primaryGenreName ? `Podcast · ${pod.primaryGenreName}` : undefined,
                        angle: 'product_match',
                        baseScore: 59,
                    });
                }
            }
        }),
    );

    await Promise.allSettled([appsTask, podcastsTask]);

    const list = Array.from(found.values());
    await onLog('success', 'appstore', `Round ${ctx.round}: found ${list.length} new domains from App Store & Apple Podcasts.`);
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

async function scoutWebAndCorporate(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const queries = ctx.round >= 2
        ? (ctx.extraQueries.length > 0 ? ctx.extraQueries.slice(0, 3) : (analysis.searchQueries || []).slice(2, 4))
        : (analysis.searchQueries || []).slice(0, 2);
    const phrase = analysis.spacedPhrase || analysis.baseName;
    const wikiPhrase = ctx.round >= 2 && ctx.extraKeywords[0] ? ctx.extraKeywords[0] : phrase;
    await onLog('info', 'web_keywords', `Round ${ctx.round}: scanning web search, Dev.to blogs, Wikidata & GLEIF corporate registry (${queries.length} fresh queries)...`);
    const found = new Map<string, DiscoveredProspect>();

    const addWebHit = (url: string | undefined, note: string, name?: string, summary?: string, source: ProspectSource = 'web_keywords') => {
        const root = extractRootDomain(url);
        if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) return;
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

    // C) Dev.to external canonical blogs (free, no key)
    const devToTask = (async () => {
        const baseTag = analysis.baseName.toLowerCase().replace(/[^a-z0-9]/g, '');
        const kwTag = ctx.round >= 2 ? getCleanKeywordSlug(ctx.extraKeywords[0]) : '';
        const tags: Array<{ tag: string; page: number }> = [];
        if (baseTag.length >= 3) tags.push({ tag: baseTag, page: ctx.round });
        if (kwTag.length >= 3 && kwTag !== baseTag) tags.push({ tag: kwTag, page: 1 });
        await Promise.allSettled(
            tags.map(async ({ tag, page }) => {
                const articles = await fetchJsonWithTimeout<Array<{
                    title?: string;
                    description?: string;
                    canonical_url?: string;
                }>>(
                    `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=15&page=${page}`,
                    7000,
                );
                if (!Array.isArray(articles)) return;
                for (const art of articles) {
                    if (!art.canonical_url) continue;
                    addWebHit(
                        art.canonical_url,
                        `Dev.to canonical blog (#${tag})`,
                        art.title?.split(/[|—–-]/)[0]?.trim(),
                        art.description || art.title,
                        'web_keywords',
                    );
                }
            }),
        );
    })();

    // D) Wikidata official websites (P856)
    const wikidataTask = (async () => {
        const search = await fetchJsonWithTimeout<{
            search?: Array<{ id?: string; label?: string; description?: string }>;
        }>(
            `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(wikiPhrase)}&language=en&format=json&limit=5`,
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

    // E) GLEIF Global LEI Corporate Registry (logs legal entity signals; enriches matched names)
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
            `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(wikiPhrase)}&page[size]=5`,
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

    await Promise.allSettled([ddgTask, braveTask, devToTask, wikidataTask, gleifTask]);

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
    await onLog('success', 'web_keywords', `Round ${ctx.round}: found ${list.length} new buyer domains from web, Dev.to & corporate registries.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 7: Software Directories (WordPress Plugins/Themes, Firefox AMO, VS Code Marketplace, Reddit)
// ---------------------------------------------------------------------------
async function scoutSoftwareDirectories(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const baseQuery = analysis.spacedPhrase || analysis.baseName;
    const kwQuery = ctx.round >= 2 && ctx.extraKeywords[0] ? ctx.extraKeywords[0] : baseQuery;
    const redditSort =
        ctx.round === 1
            ? 'relevance'
            : ctx.round === 2
                ? 'new'
                : 'top&t=year';
    const redditQuery =
        ctx.round === 1
            ? baseQuery
            : ctx.round === 2
                ? (ctx.extraKeywords[0] || baseQuery)
                : (ctx.extraKeywords[1] || ctx.extraKeywords[0] || baseQuery);
    await onLog('info', 'software_dirs', `Round ${ctx.round}: searching WordPress plugins/themes, Firefox add-ons, VS Code Marketplace & Reddit for "${kwQuery}"...`);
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
            `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(baseQuery)}&request[per_page]=15&request[page]=${ctx.round}`,
            7000,
        );
        for (const p of data?.plugins || []) {
            const root = extractRootDomain(p.homepage);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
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
            `https://addons.mozilla.org/api/v5/addons/search/?q=${encodeURIComponent(baseQuery)}&page_size=15&page=${ctx.round}`,
            7000,
        );
        const firstVal = (obj?: Record<string, string>) => {
            if (!obj) return '';
            return obj['en-US'] || Object.values(obj)[0] || '';
        };
        for (const addon of data?.results || []) {
            const root = extractRootDomain(firstVal(addon.homepage?.url));
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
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

    const wpThemesTask = (async () => {
        const data = await fetchJsonWithTimeout<{
            themes?: Array<{
                name?: string;
                slug?: string;
                homepage?: string;
                description?: string;
                author?: string | { author?: string; author_url?: string };
            }>;
        }>(
            `https://api.wordpress.org/themes/info/1.2/?action=query_themes&request[search]=${encodeURIComponent(baseQuery)}&request[per_page]=12&request[page]=${ctx.round}&request[fields][author]=true&request[fields][description]=true`,
            7000,
        );
        for (const t of data?.themes || []) {
            const authorUrl = typeof t.author === 'object' ? t.author?.author_url : undefined;
            const root = extractRootDomain(authorUrl || t.homepage);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
            const cleanName = (t.name || t.slug || '').replace(/<[^>]+>/g, '').trim();
            found.set(root, {
                domainName: root,
                source: 'software_dirs',
                sourceUrl: t.slug ? `https://wordpress.org/themes/${t.slug}/` : undefined,
                sourceNote: `WordPress theme "${cleanName}"`,
                companyName: cleanName.slice(0, 70) || undefined,
                companySummary: t.description ? t.description.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 220) : undefined,
                angle: 'product_match',
                baseScore: 58,
            });
        }
    })();

    const vsCodeTask = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
            const res = await fetch('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
                method: 'POST',
                headers: {
                    Accept: 'application/json;api-version=3.0-preview.1',
                    'Content-Type': 'application/json',
                    'User-Agent': OUTBOUND_USER_AGENT,
                },
                body: JSON.stringify({
                    filters: [{
                        criteria: [
                            { filterType: 10, value: baseQuery },
                            { filterType: 8, value: 'Microsoft.VisualStudio.Code' },
                        ],
                        pageNumber: ctx.round,
                        pageSize: 15,
                        sortBy: 4,
                        sortOrder: 0,
                    }],
                    assetTypes: [],
                    flags: 17,
                }),
                signal: controller.signal,
            });
            if (!res.ok) return;
            const data = (await res.json()) as {
                results?: Array<{
                    extensions?: Array<{
                        extensionName?: string;
                        displayName?: string;
                        shortDescription?: string;
                        publisher?: {
                            publisherName?: string;
                            displayName?: string;
                            domain?: string;
                            isDomainVerified?: boolean;
                        };
                        versions?: Array<{
                            properties?: Array<{ key?: string; value?: string }>;
                        }>;
                    }>;
                }>;
            };
            const extensions = data?.results?.[0]?.extensions || [];
            for (const ext of extensions) {
                const props = ext.versions?.[0]?.properties || [];
                const findProp = (key: string) => props.find(p => p.key === key)?.value;
                const candidateUrl =
                    ext.publisher?.domain ||
                    findProp('Microsoft.VisualStudio.Services.Links.Home') ||
                    findProp('Microsoft.VisualStudio.Services.Links.Learn') ||
                    findProp('Microsoft.VisualStudio.Services.Links.Support');
                const root = extractRootDomain(candidateUrl);
                if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
                const pubName = ext.publisher?.publisherName || '';
                const itemName = pubName && ext.extensionName ? `${pubName}.${ext.extensionName}` : '';
                found.set(root, {
                    domainName: root,
                    source: 'software_dirs',
                    sourceUrl: itemName
                        ? `https://marketplace.visualstudio.com/items?itemName=${encodeURIComponent(itemName)}`
                        : undefined,
                    sourceNote: `VS Code extension "${ext.displayName || ext.extensionName}"`,
                    companyName: ext.publisher?.displayName || ext.displayName || undefined,
                    companySummary: ext.shortDescription?.slice(0, 220) || undefined,
                    angle: 'product_match',
                    baseScore: ext.publisher?.isDomainVerified ? 66 : 61,
                });
            }
        } catch {
            /* graceful skip on VS Code Marketplace timeout/error */
        } finally {
            clearTimeout(timer);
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
            `https://www.reddit.com/search.json?q=${encodeURIComponent(redditQuery)}+${encodeURIComponent('subreddit:SaaS OR subreddit:SideProject OR subreddit:startups OR subreddit:Entrepreneur OR subreddit:smallbusiness OR subreddit:indiehackers')}&limit=15&sort=${redditSort}`,
            7000,
            { 'User-Agent': OUTBOUND_USER_AGENT },
        );
        for (const child of data?.data?.children || []) {
            const post = child.data;
            if (!post?.url) continue;
            const root = extractRootDomain(post.url);
            if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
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

    await Promise.allSettled([wpTask, wpThemesTask, amoTask, vsCodeTask, redditTask]);
    const list = Array.from(found.values());
    await onLog('success', 'software_dirs', `Round ${ctx.round}: found ${list.length} new domains from WordPress, Firefox AMO, VS Code Marketplace & Reddit.`);
    return list;
}

// ---------------------------------------------------------------------------
// Scout 8: Local Businesses (OpenStreetMap Overpass) & SEC EDGAR Form D Funded Startups
// ---------------------------------------------------------------------------
async function scoutLocalBusinesses(analysis: DomainAnalysis, onLog: ScoutLogFn, ctx: ScoutContext): Promise<DiscoveredProspect[]> {
    const phrase = (analysis.spacedPhrase || analysis.baseName).trim();
    const roundPhrase =
        ctx.round >= 2 && ctx.extraKeywords[0] && ctx.extraKeywords[0].trim().length >= 4
            ? ctx.extraKeywords[0].trim()
            : phrase;
    if (roundPhrase.length < 4) {
        await onLog('info', 'local_biz', `Skipping OpenStreetMap/SEC scan — phrase "${roundPhrase}" is too short.`);
        return [];
    }

    await onLog('info', 'local_biz', `Round ${ctx.round}: querying OpenStreetMap businesses & SEC EDGAR Form D filings for "${roundPhrase}"...`);
    const found = new Map<string, DiscoveredProspect>();

    const osmTask = (async () => {
        const osmLimit = 25 * Math.min(ctx.round, 3);
        const escaped = roundPhrase.replace(/[\\".*+?^${}()|[\]]/g, '\\$&');
        const query = `[out:json][timeout:6];(nwr["name"~"${escaped}",i]["website"];nwr["name"~"${escaped}",i]["contact:website"];);out tags ${osmLimit};`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'User-Agent': OUTBOUND_USER_AGENT,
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
                if (!root || root === analysis.sellDomain || ctx.excluded.has(root) || found.has(root)) continue;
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
    let secDomainsFound = 0;
    const secTask = (async () => {
        const secFrom = (ctx.round - 1) * 10;
        const data = await fetchJsonWithTimeout<{
            hits?: {
                total?: { value?: number };
                hits?: Array<{
                    _source?: {
                        display_names?: string[];
                        file_date?: string;
                    };
                }>;
            };
        }>(
            `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${roundPhrase}"`)}&forms=D&from=${secFrom}`,
            7000,
            { 'User-Agent': OUTBOUND_USER_AGENT },
        );
        secTotal = Number(data?.hits?.total?.value || 0);
        const hits = data?.hits?.hits || [];
        if (hits.length === 0) return;

        const baseLower = analysis.baseName.toLowerCase();
        const sigTokens = Array.from(new Set([
            ...analysis.tokens.map(t => t.toLowerCase()).filter(t => t.length >= 4),
            ...(ctx.round >= 2 ? [getCleanKeywordSlug(roundPhrase)].filter(t => t.length >= 4) : []),
        ]));
        const seenSlugs = new Set<string>();
        const entities: Array<{ name: string; slug: string; fileDate?: string }> = [];

        for (const h of hits) {
            const rawName = h._source?.display_names?.[0];
            if (!rawName) continue;
            const cleaned = rawName
                .replace(/\s*\(CIK\s*\d+\)\s*/gi, ' ')
                .replace(/,?\s+\b(Inc\.?|LLC|L\.L\.C\.|Corp\.?|Corporation|Ltd\.?|Limited|LP|L\.P\.|Co\.?|Company|Holdings|Group)\b\.?\s*$/gi, '')
                .replace(/\s+/g, ' ')
                .trim();
            if (!cleaned) continue;
            const slug = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (slug.length < 4 || slug.length > 24 || seenSlugs.has(slug)) continue;
            const matchesBase = slug.includes(baseLower) || baseLower.includes(slug);
            const matchesToken = sigTokens.some(tok => slug.includes(tok));
            if (!matchesBase && !matchesToken) continue;
            seenSlugs.add(slug);
            entities.push({ name: cleaned, slug, fileDate: h._source?.file_date });
            if (entities.length >= 6) break;
        }

        if (entities.length === 0) return;
        const resolver = new dns.Resolver({ timeout: 1200, tries: 1 });
        resolver.setServers(['1.1.1.1', '8.8.8.8']);
        const secTlds = ['com', 'ai', 'io', 'co'];

        await Promise.allSettled(
            entities.map(async (ent) => {
                for (const tld of secTlds) {
                    const domain = `${ent.slug}.${tld}`;
                    if (domain === analysis.sellDomain || ctx.excluded.has(domain) || found.has(domain)) continue;
                    const active = await checkDomainActiveDns(domain, resolver);
                    if (active && !found.has(domain) && !ctx.excluded.has(domain)) {
                        found.set(domain, {
                            domainName: domain,
                            source: 'sec_form_d',
                            sourceUrl: 'https://www.sec.gov/edgar/search/',
                            sourceNote: `SEC Form D funded filing: ${ent.name}${ent.fileDate ? ` (${ent.fileDate})` : ''}`,
                            companyName: ent.name,
                            angle: 'product_match',
                            baseScore: 72,
                        });
                        secDomainsFound++;
                        break;
                    }
                }
            }),
        );
    })();

    await Promise.allSettled([osmTask, secTask]);
    if (secTotal > 0) {
        await onLog('info', 'local_biz', `SEC EDGAR Form D shows ${secTotal.toLocaleString('en-US')} funded filing(s) mentioning "${roundPhrase}" (${secDomainsFound} new active domain(s) resolved).`);
    }
    const list = Array.from(found.values());
    await onLog('success', 'local_biz', `Round ${ctx.round}: found ${list.length} new real-world business & Form D startup domains.`);
    return list;
}

// ---------------------------------------------------------------------------
// Orchestrator: Run enabled scopes in parallel, dedupe, score, and cap
// ---------------------------------------------------------------------------
export async function runDiscoveryScouts(
    analysis: DomainAnalysis,
    enabledScopes: string[],
    onLog: ScoutLogFn = () => {},
    options: DiscoveryScoutOptions = {},
): Promise<DiscoveredProspect[]> {
    const scopeSet = new Set(
        (enabledScopes && enabledScopes.length > 0 ? enabledScopes : ALL_CAMPAIGN_SCOPES)
            .map(s => s.trim().toLowerCase()),
    );
    const excluded = new Set<string>();
    if (options.excludeDomains) {
        for (const d of options.excludeDomains) {
            const clean = d.trim().toLowerCase();
            if (clean) excluded.add(clean);
        }
    }
    const ctx: ScoutContext = {
        round: Math.max(1, Math.floor(options.round || 1)),
        excluded,
        extraQueries: (options.extraQueries || []).map(q => q.trim()).filter(Boolean),
        extraKeywords: (options.extraKeywords || []).map(k => k.trim().toLowerCase()).filter(Boolean),
    };

    const tasks: Array<Promise<DiscoveredProspect[]>> = [];
    if (scopeSet.has('taken_tlds')) tasks.push(scoutTakenTlds(analysis, onLog, ctx));
    if (scopeSet.has('crt_variants')) tasks.push(scoutCrtAndDnsVariants(analysis, onLog, ctx));
    if (scopeSet.has('github')) tasks.push(scoutGithubAndNpm(analysis, onLog, ctx));
    if (scopeSet.has('hackernews')) tasks.push(scoutHackerNews(analysis, onLog, ctx));
    if (scopeSet.has('appstore')) tasks.push(scoutAppStore(analysis, onLog, ctx));
    if (scopeSet.has('software_dirs')) tasks.push(scoutSoftwareDirectories(analysis, onLog, ctx));
    if (scopeSet.has('local_biz')) tasks.push(scoutLocalBusinesses(analysis, onLog, ctx));
    if (scopeSet.has('web_keywords')) tasks.push(scoutWebAndCorporate(analysis, onLog, ctx));

    const settled = await Promise.allSettled(tasks);
    const merged = new Map<string, { prospect: DiscoveredProspect; scopes: Set<ProspectSource>; notes: Set<string>; emails: Set<string> }>();

    for (const result of settled) {
        if (result.status !== 'fulfilled') {
            await onLog('warning', 'discovery', `One scout failed: ${String(result.reason)}`);
            continue;
        }
        for (const p of result.value) {
            const cleanDomain = p.domainName.trim().toLowerCase();
            if (!cleanDomain || cleanDomain === analysis.sellDomain || excluded.has(cleanDomain)) continue;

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
