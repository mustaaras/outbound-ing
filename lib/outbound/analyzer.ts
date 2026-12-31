import { TLD_KEYWORDS } from '@/lib/tld-keywords';
import { generateLlmText, getConfiguredLlmInfo, getLlmStats, stripJsonFences } from '@/lib/outbound/llm';

export interface DomainAnalysis {
    sellDomain: string;
    baseName: string;
    tld: string;
    tokens: string[];
    spacedPhrase: string;
    tldKeywords: string[];
    synonyms: string[];
    searchQueries: string[];
    buyerPersonas: string[];
    industry: string;
    upgradeAngles: string[];
    summary: string;
    llmUsed: string | null;
    discoveryRound?: number;
    usedQueries?: string[];
    discoveryExhausted?: boolean;
    lastRoundAdded?: number;
}

export const MAX_AUTOPILOT_DISCOVERY_ROUNDS = 3;
export const MAX_MANUAL_DISCOVERY_ROUNDS = 5;

export function readDiscoveryMeta(analysis: unknown): {
    round: number;
    usedQueries: string[];
    exhausted: boolean;
    lastRoundAdded: number;
} {
    if (!analysis || typeof analysis !== 'object') {
        return { round: 1, usedQueries: [], exhausted: false, lastRoundAdded: 0 };
    }
    const obj = analysis as Record<string, unknown>;
    const rawRound = Number(obj.discoveryRound);
    const round = Number.isFinite(rawRound) && rawRound >= 1 ? Math.floor(rawRound) : 1;
    const usedQueries = Array.isArray(obj.usedQueries)
        ? obj.usedQueries.map(q => String(q || '').trim()).filter(Boolean)
        : [];
    const exhausted = Boolean(obj.discoveryExhausted);
    const rawAdded = Number(obj.lastRoundAdded);
    const lastRoundAdded = Number.isFinite(rawAdded) && rawAdded >= 0 ? Math.floor(rawAdded) : 0;
    return { round, usedQueries, exhausted, lastRoundAdded };
}

// Curated ~420-word dictionary focused on tech, SaaS, commerce, brand, finance,
// health, energy, AI, and domain-investing compounds for accurate DP segmentation.
const BRAND_WORDS = new Set<string>([
    // AI / Data / Compute
    'ai', 'ml', 'llm', 'mllm', 'gpt', 'nlp', 'agi', 'api', 'sdk', 'cli', 'sql', 'gpu', 'cpu',
    'data', 'model', 'models', 'agent', 'agents', 'bot', 'bots', 'chat', 'voice', 'vision',
    'neural', 'deep', 'smart', 'auto', 'prompt', 'vector', 'graph', 'index', 'search', 'query',
    'tensor', 'token', 'tokens', 'embed', 'rag', 'eval', 'train', 'infer', 'gen', 'synth',
    'logic', 'mind', 'brain', 'cortex', 'neuron', 'sense', 'sight', 'pulse', 'signal', 'wave',
    'spark', 'nova', 'aura', 'echo', 'core', 'meta', 'omni', 'hyper', 'ultra', 'mega', 'micro',
    'nano', 'quant', 'cyber', 'crypto', 'chain', 'block', 'defi', 'web', 'net', 'node', 'nodes',
    // Cloud / Infra / Dev
    'cloud', 'sky', 'edge', 'mesh', 'grid', 'stack', 'layer', 'pipe', 'pipeline', 'stream',
    'flow', 'flux', 'sync', 'async', 'cache', 'queue', 'proxy', 'route', 'router', 'gateway',
    'host', 'hosting', 'server', 'serve', 'deploy', 'build', 'ship', 'launch', 'run', 'ops',
    'devops', 'infra', 'sec', 'cyber', 'trust', 'guard', 'shield', 'vault', 'lock', 'key',
    'keys', 'auth', 'pass', 'safe', 'secure', 'zero', 'code', 'codex', 'coder', 'dev', 'devs',
    'hack', 'git', 'repo', 'diff', 'merge', 'patch', 'lint', 'test', 'bench', 'load', 'scale',
    'speed', 'fast', 'quick', 'rapid', 'turbo', 'boost', 'snap', 'flash', 'ping', 'trace',
    'log', 'logs', 'audit', 'monitor', 'alert', 'watch', 'track', 'meter', 'probe', 'scan',
    'check', 'verify', 'proof', 'cert', 'sign', 'link', 'links', 'url', 'dns', 'domain',
    'domains', 'tld', 'name', 'names', 'brand', 'brands', 'site', 'sites', 'page', 'pages',
    'app', 'apps', 'soft', 'tech', 'tool', 'tools', 'kit', 'kits', 'box', 'hub', 'lab', 'labs',
    'forge', 'craft', 'works', 'work', 'studio', 'studios', 'space', 'zone', 'base', 'desk',
    'dock', 'port', 'bay', 'pad', 'deck', 'board', 'grid', 'map', 'maps', 'path', 'paths',
    'way', 'ways', 'lens', 'view', 'views', 'scope', 'radar', 'atlas', 'guide', 'pilot',
    'copilot', 'helm', 'nav', 'compass', 'orbit', 'shift', 'drift', 'bridge', 'portal', 'gate',
    // Product / Business / SaaS
    'pro', 'plus', 'prime', 'max', 'mini', 'lite', 'neo', 'next', 'new', 'now', 'one', 'hq',
    'go', 'get', 'try', 'use', 'my', 'our', 'your', 'all', 'any', 'top', 'best', 'true', 'pure',
    'open', 'free', 'easy', 'simple', 'clear', 'clean', 'fresh', 'bright', 'bold', 'sharp',
    'fine', 'fair', 'sure', 'real', 'live', 'real', 'plan', 'plans', 'task', 'tasks', 'todo',
    'note', 'notes', 'doc', 'docs', 'file', 'files', 'form', 'forms', 'sheet', 'sheets',
    'slide', 'deck', 'chart', 'charts', 'metric', 'metrics', 'stat', 'stats', 'rank', 'score',
    'grade', 'rate', 'rates', 'price', 'prices', 'cost', 'costs', 'quote', 'deal', 'deals',
    'sale', 'sales', 'sell', 'buy', 'shop', 'store', 'cart', 'bag', 'mall', 'mart', 'market',
    'trade', 'swap', 'flip', 'drop', 'bid', 'bids', 'list', 'lists', 'find', 'hunt', 'scout',
    'lead', 'leads', 'crm', 'erp', 'hr', 'team', 'teams', 'crew', 'club', 'group', 'tribe',
    'peer', 'peers', 'meet', 'call', 'talk', 'mail', 'email', 'inbox', 'send', 'post', 'push',
    'ping', 'reach', 'out', 'bound', 'outbound', 'growth', 'grow', 'lift', 'rise', 'peak',
    'apex', 'edge', 'lead', 'win', 'goal', 'goals', 'kpi', 'roi', 'seo', 'ads', 'ad', 'copy',
    'brand', 'logo', 'icon', 'font', 'theme', 'ui', 'ux', 'pixel', 'grid', 'wire', 'frame',
    'media', 'press', 'news', 'feed', 'feeds', 'blog', 'book', 'books', 'read', 'write', 'edit',
    'clip', 'clips', 'video', 'audio', 'sound', 'music', 'song', 'tune', 'beat', 'pod', 'cast',
    'photo', 'image', 'pic', 'pics', 'art', 'draw', 'paint', 'mesh', 'render', 'anim', 'game',
    'games', 'play', 'fun', 'quest', 'arena', 'match', 'score', 'sport', 'fit', 'gym', 'run',
    // Finance / Legal / Ops
    'pay', 'pays', 'paid', 'bill', 'bills', 'cash', 'coin', 'coins', 'bank', 'banks', 'fund',
    'funds', 'fin', 'fintech', 'loan', 'loans', 'lend', 'debt', 'tax', 'taxes', 'vat', 'cap',
    'capital', 'asset', 'assets', 'wealth', 'gold', 'mint', 'bond', 'stock', 'equity', 'yield',
    'hedge', 'risk', 'insure', 'cover', 'claim', 'law', 'legal', 'case', 'rules', 'comply',
    'liq', 'liquid', 'spend', 'save', 'saver', 'budget', 'ledger', 'stripe', 'card', 'cards',
    'wallet', 'vault', 'treasury', 'invoice', 'payroll', 'charge', 'margin', 'profit', 'rev',
    // Health / Bio / Climate / Real World
    'health', 'med', 'medi', 'care', 'cure', 'clinic', 'doc', 'nurse', 'bio', 'gene', 'dna',
    'lab', 'pill', 'drug', 'pharma', 'mind', 'mood', 'calm', 'sleep', 'well', 'life', 'vital',
    'solar', 'wind', 'sun', 'ray', 'power', 'volt', 'watt', 'amp', 'grid', 'energy', 'green',
    'eco', 'leaf', 'tree', 'earth', 'geo', 'terra', 'aqua', 'water', 'hydro', 'air', 'carbon',
    'clean', 'climate', 'farm', 'agro', 'food', 'chef', 'cook', 'meal', 'diet', 'brew', 'cafe',
    'coffee', 'wine', 'beer', 'tea', 'fresh', 'home', 'homes', 'house', 'room', 'rooms', 'rent',
    'lease', 'prop', 'land', 'city', 'urban', 'town', 'road', 'map', 'trip', 'tour', 'travel',
    'fly', 'flight', 'ride', 'car', 'cars', 'auto', 'drive', 'ev', 'fleet', 'ship', 'cargo',
    'freight', 'pack', 'box', 'move', 'pet', 'pets', 'dog', 'cat', 'kid', 'kids', 'baby',
    'family', 'edu', 'learn', 'study', 'class', 'school', 'tutor', 'quiz', 'exam', 'skill',
    'skills', 'job', 'jobs', 'hire', 'work', 'talent', 'gig', 'gigs', 'event', 'events',
    'ticket', 'show', 'club', 'bar', 'shop', 'wear', 'style', 'mode', 'luxe', 'lux', 'glow',
    'skin', 'hair', 'beauty', 'fashion', 'watch', 'ring', 'gem', 'star', 'stars', 'moon',
    'fire', 'ice', 'stone', 'iron', 'steel', 'wood', 'sand', 'blue', 'red', 'black', 'white',
    'silver', 'amber', 'first', 'last', 'main', 'high', 'low', 'big', 'tiny', 'long', 'short',
    'local', 'global', 'world', 'super', 'hyper', 'ever', 'well', 'good', 'great', 'smart',
    'wise', 'swift', 'solid', 'prime', 'logic', 'pulse', 'pivot', 'helix', 'nexus', 'prism',
    'forge', 'drift', 'crest', 'ridge', 'brook', 'field', 'haven', 'harbor', 'beacon', 'spark',
    'bridge', 'anchor', 'summit', 'zenith', 'vertex', 'matrix', 'vector', 'cipher', 'signal',
    'agentic', 'prompt', 'studio', 'cloud', 'scale', 'pilot', 'stack', 'forge', 'craft', 'sense',
    'direct', 'remote', 'hybrid', 'modern', 'native', 'active', 'atomic', 'binary', 'bright',
    'carbon', 'circle', 'copper', 'cosmic', 'credit', 'crypto', 'custom', 'demand', 'deploy',
    'design', 'detail', 'device', 'dialog', 'digital', 'domain', 'double', 'driver', 'engine',
    'equity', 'estate', 'events', 'export', 'factor', 'family', 'filter', 'flight', 'folder',
    'format', 'future', 'garden', 'garage', 'global', 'golden', 'handle', 'harbor', 'health',
    'helper', 'holder', 'impact', 'import', 'income', 'inject', 'inline', 'inputs', 'inside',
    'invest', 'island', 'junior', 'launch', 'layout', 'leader', 'ledger', 'legacy', 'letter',
    'liquid', 'listen', 'living', 'loader', 'logger', 'lookup', 'lounge', 'luxury', 'magnet',
    'manage', 'manual', 'mapper', 'market', 'master', 'member', 'memory', 'mental', 'mentor',
    'merger', 'method', 'metric', 'mobile', 'modern', 'module', 'moment', 'motion', 'motors',
    'moving', 'nation', 'native', 'nature', 'nearby', 'neural', 'normal', 'notice', 'notify',
    'number', 'object', 'office', 'offset', 'online', 'option', 'oracle', 'orange', 'origin',
    'output', 'owner', 'packet', 'palace', 'panels', 'parcel', 'parent', 'parser', 'patent',
    'payout', 'people', 'period', 'permit', 'person', 'phrase', 'picker', 'pillar', 'planet',
    'player', 'plugin', 'pocket', 'points', 'policy', 'polish', 'portal', 'poster', 'powder',
    'prefix', 'preset', 'pretty', 'prices', 'prints', 'profit', 'prompt', 'proper', 'public',
    'puppet', 'purple', 'puzzle', 'python', 'radius', 'random', 'rating', 'reader', 'realty',
    'recipe', 'record', 'reddit', 'reduce', 'refund', 'region', 'remote', 'rental', 'repair',
    'repeat', 'replay', 'report', 'rescue', 'resize', 'resort', 'retail', 'return', 'review',
    'reward', 'ribbon', 'rocket', 'roller', 'router', 'runner', 'safari', 'safety', 'salary',
    'sample', 'saving', 'scaler', 'schema', 'scheme', 'school', 'screen', 'script', 'scroll',
    'search', 'season', 'second', 'secret', 'sector', 'secure', 'select', 'seller', 'sender',
    'senior', 'sensor', 'serial', 'series', 'server', 'shadow', 'shared', 'sheets', 'shield',
    'signal', 'silent', 'silver', 'simple', 'single', 'sketch', 'skills', 'slider', 'smooth',
    'social', 'socket', 'source', 'spacer', 'speech', 'speedy', 'sphere', 'spider', 'splash',
    'sports', 'spread', 'spring', 'square', 'stable', 'stacks', 'stages', 'static', 'status',
    'steady', 'sticky', 'stocks', 'stored', 'stream', 'street', 'strict', 'string', 'stripe',
    'strong', 'studio', 'stylus', 'submit', 'subway', 'suffix', 'summer', 'summit', 'supply',
    'survey', 'switch', 'symbol', 'syntax', 'system', 'tables', 'tablet', 'target', 'temple',
    'tenant', 'tender', 'tennis', 'ticket', 'timber', 'timing', 'toggle', 'tokens', 'topics',
    'tracer', 'tracks', 'trader', 'trains', 'travel', 'trends', 'triple', 'trophy', 'tunnel',
    'tutors', 'typing', 'unique', 'unlock', 'update', 'upload', 'uptime', 'urgent', 'useful',
    'valley', 'valued', 'values', 'vendor', 'verify', 'vertex', 'vessel', 'videos', 'viewer',
    'violet', 'virtue', 'vision', 'visual', 'volume', 'voting', 'voyage', 'wallet', 'wander',
    'wealth', 'weekly', 'weight', 'widget', 'window', 'winner', 'winter', 'wiring', 'wizard',
    'worker', 'writer', 'yellow',
    'camp', 'camps', 'campground', 'campgrounds', 'ground', 'grounds', 'park', 'parks',
    'trail', 'trails', 'outdoor', 'outdoors', 'cabin', 'cabins', 'lodge', 'hotel', 'hotels',
    'beach', 'mountain', 'lake', 'forest', 'river', 'creek', 'wild', 'rv',
    'ca', 'ny', 'tx', 'fl', 'uk', 'us', 'eu',
]);

// Also include common suffixes/short tokens used in tech domains.
function wordScore(word: string): number {
    if (BRAND_WORDS.has(word)) {
        // Favor longer meaningful dictionary words over tiny fragments
        return word.length * word.length + 10;
    }
    return -100 - word.length * 4;
}

function dpSegmentAlpha(chunk: string): string[] {
    const lower = chunk.toLowerCase();
    if (lower.length <= 4) return [lower];
    if (BRAND_WORDS.has(lower)) return [lower];

    const n = lower.length;
    const dp = new Array<number>(n + 1).fill(-Infinity);
    const back = new Array<number>(n + 1).fill(0);
    dp[0] = 0;

    for (let i = 1; i <= n; i++) {
        for (let j = Math.max(0, i - 14); j < i; j++) {
            const seg = lower.slice(j, i);
            if (seg.length === 1 && !['a', 'i', 'x'].includes(seg)) continue;
            const sc = dp[j] + wordScore(seg);
            if (sc > dp[i]) {
                dp[i] = sc;
                back[i] = j;
            }
        }
    }

    const parts: string[] = [];
    let cur = n;
    while (cur > 0) {
        parts.unshift(lower.slice(back[cur], cur));
        cur = back[cur];
    }

    // If segmentation produced mostly unknown/tiny fragments, keep the whole chunk
    const knownChars = parts
        .filter(p => BRAND_WORDS.has(p))
        .reduce((sum, p) => sum + p.length, 0);
    if (knownChars / lower.length < 0.55) {
        return [lower];
    }

    return parts;
}

/**
 * Splits a domain base name into meaningful brand tokens.
 * Examples:
 *  - "cloudpulse" -> ["cloud", "pulse"]
 *  - "solargrid"  -> ["solar", "grid"]
 *  - "mllm"       -> ["mllm"]
 *  - "ai-agent2"  -> ["ai", "agent", "2"]
 */
export function segmentDomainBase(baseName: string): string[] {
    const clean = baseName
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?/, '')
        .split('.')[0] || '';

    if (!clean) return [];

    // 1. Split on explicit delimiters (-, _)
    const delimParts = clean.split(/[-_]+/).filter(Boolean);
    const tokens: string[] = [];

    for (const part of delimParts) {
        // 2. Split on letter/digit boundaries
        const boundaryParts = part.match(/[a-z]+|\d+/g) || [part];
        for (const bp of boundaryParts) {
            if (/^\d+$/.test(bp)) {
                tokens.push(bp);
            } else {
                tokens.push(...dpSegmentAlpha(bp));
            }
        }
    }

    return tokens.filter(Boolean);
}

async function fetchDatamuseSynonyms(phrase: string): Promise<string[]> {
    if (!phrase || phrase.length < 2) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
        const res = await fetch(
            `https://api.datamuse.com/words?ml=${encodeURIComponent(phrase)}&max=8`,
            {
                signal: controller.signal,
                headers: { 'User-Agent': 'outbound.ing/1.0' },
            },
        );
        if (!res.ok) return [];
        const data = (await res.json()) as Array<{ word?: string }>;
        if (!Array.isArray(data)) return [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of data) {
            const w = (item.word || '').trim().toLowerCase();
            if (!w || w.length < 3 || seen.has(w)) continue;
            if (/[^a-z0-9\s-]/.test(w)) continue;
            seen.add(w);
            out.push(w);
            if (out.length >= 8) break;
        }
        return out;
    } catch {
        return [];
    } finally {
        clearTimeout(timer);
    }
}

function parseDomainParts(domain: string): { sellDomain: string; baseName: string; tld: string } {
    const clean = domain
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?/, '')
        .replace(/\/.*$/, '');
    const dotIdx = clean.indexOf('.');
    if (dotIdx === -1) {
        return { sellDomain: clean, baseName: clean, tld: '' };
    }
    return {
        sellDomain: clean,
        baseName: clean.slice(0, dotIdx),
        tld: clean.slice(dotIdx + 1),
    };
}

function buildDeterministicAnalysis(
    sellDomain: string,
    baseName: string,
    tld: string,
    tokens: string[],
    spacedPhrase: string,
    tldKeywords: string[],
    synonyms: string[],
): DomainAnalysis {
    const primaryTldHint = tldKeywords[0] || '';
    const isShortAcronym = baseName.length <= 4 && tokens.length === 1;

    const searchQueries = Array.from(new Set([
        `"${baseName}"`,
        spacedPhrase !== baseName ? `"${spacedPhrase}"` : '',
        primaryTldHint ? `"${spacedPhrase}" ${primaryTldHint}` : `"${spacedPhrase}" company`,
        synonyms[0] ? `"${spacedPhrase}" ${synonyms[0]}` : `"${spacedPhrase}" software`,
    ].filter(Boolean))).slice(0, 4);

    const industry = primaryTldHint
        ? `${primaryTldHint.charAt(0).toUpperCase()}${primaryTldHint.slice(1)} / Digital Brand`
        : isShortAcronym
            ? 'Short Acronym / Tech Brand'
            : 'Technology / Commercial Brand';

    const buyerPersonas = [
        `Existing companies operating on ${baseName} across other TLDs (.io, .co, .net, .org, .ai, .app)`,
        `Startups using prefix/suffix workarounds (get${baseName}, try${baseName}, ${baseName}hq, ${baseName}app)`,
        isShortAcronym
            ? `AI, SaaS, or developer-tool projects whose acronym is "${baseName.toUpperCase()}"`
            : `${primaryTldHint || 'SaaS'} products & brands targeting "${spacedPhrase}"`,
    ];

    const upgradeAngles = tld === 'com'
        ? [
            'Exact-match .com upgrade for credibility and direct type-in traffic',
            'Eliminate brand leakage and email confusion from non-.com TLDs or hyphen/prefix domains',
            'Defensive brand protection against competitors',
        ]
        : [
            `Category-defining .${tld} brand alignment`,
            'Defensive brand protection and product expansion',
            'Cleaner, shorter, more memorable alternative to workaround domains',
        ];

    const summary = isShortAcronym
        ? `${sellDomain} is a compact ${baseName.length}-character .${tld} asset suited for tech, AI, or brand-acronym buyers.`
        : `${sellDomain} combines "${tokens.join(' + ')}" on .${tld}, targeting ${industry.toLowerCase()} buyers and exact-match domain holders.`;

    return {
        sellDomain,
        baseName,
        tld,
        tokens,
        spacedPhrase,
        tldKeywords,
        synonyms,
        searchQueries,
        buyerPersonas,
        industry,
        upgradeAngles,
        summary,
        llmUsed: null,
    };
}

/**
 * Analyzes a domain being sold from multiple scopes:
 *  - Compound word segmentation
 *  - TLD keyword mapping
 *  - Free Datamuse semantic keyword expansion
 *  - Optional free-tier LLM buyer-persona & search-query synthesis
 */
export async function analyzeDomain(
    domainInput: string,
    opts?: { useLlm?: boolean },
): Promise<DomainAnalysis> {
    const { sellDomain, baseName, tld } = parseDomainParts(domainInput);
    const tokens = segmentDomainBase(baseName);
    const spacedPhrase = tokens.length > 0 ? tokens.join(' ') : baseName;
    const tldKeywords = TLD_KEYWORDS[`.${tld}`] || [];

    // Free Datamuse semantic expansion (skip single short acronyms that return noisy results)
    const synonyms = baseName.length >= 4 && tokens.join('').length >= 4
        ? await fetchDatamuseSynonyms(spacedPhrase)
        : [];

    const fallback = buildDeterministicAnalysis(
        sellDomain,
        baseName,
        tld,
        tokens,
        spacedPhrase,
        tldKeywords,
        synonyms,
    );

    if (opts?.useLlm === false) {
        return fallback;
    }

    const llmInfo = getConfiguredLlmInfo();
    if (!llmInfo) {
        return fallback;
    }

    const prompt = `Analyze the domain name "${sellDomain}" for outbound buyer prospecting.
Parsed tokens: ${JSON.stringify(tokens)}
Spaced phrase: "${spacedPhrase}"
TLD context keywords: ${JSON.stringify(tldKeywords)}
Related keywords: ${JSON.stringify(synonyms)}

Return strictly valid JSON with this exact shape:
{
  "industry": "short 2-5 word industry label",
  "summary": "1 concise sentence describing who this domain fits best",
  "buyerPersonas": ["3 short specific buyer persona bullets"],
  "searchQueries": ["4 crisp search engine queries to find real companies/products who should buy this domain"],
  "upgradeAngles": ["3 concise outreach value angles without using the word escrow"]
}`;

    const raw = await generateLlmText(prompt, {
        system: 'You are an expert domain broker and buyer-research analyst. Respond with raw JSON only.',
        json: true,
        timeoutMs: 18000,
        maxTokens: 450,
        temperature: 0.3,
    });

    if (!raw) return fallback;

    try {
        const parsed = JSON.parse(stripJsonFences(raw)) as Partial<DomainAnalysis>;
        const cleanList = (val: unknown, max: number, fb: string[]): string[] => {
            if (!Array.isArray(val)) return fb;
            const filtered = val
                .map(x => String(x || '').trim())
                .filter(s => s.length >= 3 && !/\bescrow\b/i.test(s));
            return filtered.length > 0 ? filtered.slice(0, max) : fb;
        };

        return {
            ...fallback,
            industry: typeof parsed.industry === 'string' && parsed.industry.trim()
                ? parsed.industry.trim().slice(0, 80)
                : fallback.industry,
            summary: typeof parsed.summary === 'string' && parsed.summary.trim()
                ? parsed.summary.trim().replace(/\bescrow\b/gi, 'buyer protection').slice(0, 260)
                : fallback.summary,
            buyerPersonas: cleanList(parsed.buyerPersonas, 4, fallback.buyerPersonas),
            searchQueries: cleanList(parsed.searchQueries, 5, fallback.searchQueries),
            upgradeAngles: cleanList(parsed.upgradeAngles, 4, fallback.upgradeAngles),
            llmUsed: getLlmStats().lastModelUsed || `${llmInfo.provider}:${llmInfo.model}`,
        };
    } catch (err) {
        console.warn('[Outbound Analyzer] Failed to parse LLM JSON, using deterministic analysis:', err);
        return fallback;
    }
}

/**
 * Generates fresh, non-overlapping search queries and adjacent keywords for
 * Round 2+ discovery passes so re-running a domain surfaces genuinely new buyers.
 */
export async function expandDiscoveryForRound(
    analysis: DomainAnalysis,
    round: number,
    previousQueries: string[],
    excludedSample: string[],
): Promise<{ queries: string[]; keywords: string[] }> {
    const prevLower = new Set(previousQueries.map(q => q.trim().toLowerCase()).filter(Boolean));
    const phrase = analysis.spacedPhrase || analysis.baseName;

    const roundModifiers =
        round === 2
            ? ['software', 'startup', 'platform', 'app', 'agency', 'tools']
            : round === 3
                ? ['company', 'solutions', 'services', 'studio', 'labs', 'saas']
                : ['brand', 'product', 'tech', 'digital', 'group', 'network'];

    // Deterministic keywords pool from synonyms, TLD keywords, and longer tokens
    const rawKeywords = [
        ...(analysis.synonyms || []),
        ...(analysis.tldKeywords || []),
        ...(analysis.tokens || []).filter(t => t.length >= 3 && t !== analysis.baseName),
    ]
        .map(k => k.trim().toLowerCase())
        .filter(k => k.length >= 3);

    const detKeywords: string[] = [];
    const seenKw = new Set<string>();
    // Rotate starting index slightly by round so later rounds explore different synonyms
    const offset = rawKeywords.length > 0 ? ((round - 2) * 2) % rawKeywords.length : 0;
    const rotated = [...rawKeywords.slice(offset), ...rawKeywords.slice(0, offset)];
    for (const k of rotated) {
        if (!seenKw.has(k)) {
            seenKw.add(k);
            detKeywords.push(k);
        }
    }

    // Deterministic queries pool: unused analysis queries, then synonym & modifier combos
    const detQueryCandidates: string[] = [
        ...(analysis.searchQueries || []),
        ...detKeywords.slice(0, 3).map(kw => `"${kw}" ${roundModifiers[0]}`),
        ...roundModifiers.slice(0, 3).map(mod => `"${phrase}" ${mod}`),
        ...detKeywords.slice(0, 2).map(kw => `"${phrase}" "${kw}"`),
    ];
    const detQueries: string[] = [];
    const seenQ = new Set<string>(prevLower);
    for (const q of detQueryCandidates) {
        const clean = q.trim();
        const key = clean.toLowerCase();
        if (clean.length >= 3 && !seenQ.has(key)) {
            seenQ.add(key);
            detQueries.push(clean);
        }
    }

    const llmInfo = getConfiguredLlmInfo();
    if (!llmInfo) {
        return {
            queries: detQueries.slice(0, 5),
            keywords: detKeywords.slice(0, 4),
        };
    }

    const prompt = `We are running Round ${round} of outbound buyer discovery for the domain "${analysis.sellDomain}".
Industry: ${analysis.industry}
Spaced phrase: "${phrase}"
Buyer personas: ${JSON.stringify(analysis.buyerPersonas)}
Queries already used in earlier rounds (DO NOT repeat or closely paraphrase): ${JSON.stringify(previousQueries.slice(-12))}
Sample already-found domains (find DIFFERENT adjacent companies/startups likely to buy or rebrand to "${analysis.sellDomain}"): ${JSON.stringify(excludedSample.slice(0, 15))}

Return strictly valid JSON with this exact shape:
{
  "queries": ["4-5 brand-new search queries targeting adjacent niches, funded startups, or companies using workaround names"],
  "keywords": ["3-4 concise 1-2 word adjacent niche/product keywords not equal to '${analysis.baseName}'"]
}`;

    const raw = await generateLlmText(prompt, {
        system: 'You are an expert domain broker finding fresh waves of end-user buyers. Respond with raw JSON only.',
        json: true,
        timeoutMs: 15000,
        maxTokens: 350,
        temperature: 0.5,
    });

    if (!raw) {
        return {
            queries: detQueries.slice(0, 5),
            keywords: detKeywords.slice(0, 4),
        };
    }

    try {
        const parsed = JSON.parse(stripJsonFences(raw)) as { queries?: unknown; keywords?: unknown };
        const finalQueries: string[] = [];
        const qSeen = new Set<string>(prevLower);
        if (Array.isArray(parsed.queries)) {
            for (const item of parsed.queries) {
                const clean = String(item || '').trim();
                const key = clean.toLowerCase();
                if (clean.length >= 3 && !qSeen.has(key)) {
                    qSeen.add(key);
                    finalQueries.push(clean);
                }
            }
        }
        for (const fb of detQueries) {
            if (finalQueries.length >= 5) break;
            const key = fb.toLowerCase();
            if (!qSeen.has(key)) {
                qSeen.add(key);
                finalQueries.push(fb);
            }
        }

        const finalKeywords: string[] = [];
        const kSeen = new Set<string>();
        if (Array.isArray(parsed.keywords)) {
            for (const item of parsed.keywords) {
                const clean = String(item || '').trim().toLowerCase();
                if (clean.length >= 3 && clean !== analysis.baseName && !kSeen.has(clean)) {
                    kSeen.add(clean);
                    finalKeywords.push(clean);
                }
            }
        }
        for (const fb of detKeywords) {
            if (finalKeywords.length >= 4) break;
            if (!kSeen.has(fb)) {
                kSeen.add(fb);
                finalKeywords.push(fb);
            }
        }

        return {
            queries: finalQueries.slice(0, 5),
            keywords: finalKeywords.slice(0, 4),
        };
    } catch {
        return {
            queries: detQueries.slice(0, 5),
            keywords: detKeywords.slice(0, 4),
        };
    }
}
