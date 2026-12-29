/**
 * Built-in + customizable trademark and brand-safety guard for outbound campaigns.
 * Prevents cold outreach for high-risk trademarked, abusive, or sensitive domains
 * that could trigger UDRP complaints or burn sender email reputation.
 */

export const SUBSTRING_TRADEMARK_BLOCKLIST: readonly string[] = [
    'spacex',
    'starlink',
    'terafab',
    'openai',
    'chatgpt',
    'anthropic',
    'claude',
    'cloudecowork',
    'google',
    'gemini',
    'iphone',
    'microsoft',
    'facebook',
    'instagram',
    'whatsapp',
    'netflix',
    'spotify',
    'airbnb',
    'paypal',
    'shopify',
    'nvidia',
    'salesforce',
    'cloudflare',
    'github',
    'vercel',
    'supabase',
    'tiktok',
    'youtube',
    'nintendo',
    'samsung',
    '1password',
    'purevpn',
    'supervpn',
    'opendns',
    'lemonade',
    'godox',
    'formlabs',
    'tractive',
    'tenergy',
    'iclone',
    'pinelabs',
    'antlabs',
    'watchflix',
    'stargate',
    'gpt',
    'vllm',
    'usdt',
    'iptv',
    'porn',
    'fuck',
    'shit',
    'abolisheu',
    'propaganda',
];

export const EXACT_TOKEN_TRADEMARK_BLOCKLIST: readonly string[] = [
    'tesla',
    'apple',
    'amazon',
    'aws',
    'meta',
    'uber',
    'stripe',
    'intel',
    'adobe',
    'oracle',
    'figma',
    'canva',
    'notion',
    'discord',
    'slack',
    'zoom',
    'reddit',
    'twitch',
    'nike',
    'adidas',
    'disney',
    'sony',
    'ikas',
    'opap',
    'unsw',
    'fapp',
    'xxx',
    'gorklon',
];

export interface DomainSafetyResult {
    blocked: boolean;
    reason: string | null;
    matchedTerm: string | null;
    source: 'custom' | 'trademark' | null;
}

export interface DomainSafetyOptions {
    skipTrademarks?: boolean;
    excludedPatterns?: string[];
}

export function normalizeDomainForSafetyCheck(raw: string): string {
    return (raw || '')
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?/, '')
        .replace(/\/.*$/, '');
}

export function checkDomainOutboundSafety(
    domain: string,
    options: DomainSafetyOptions = {},
): DomainSafetyResult {
    const cleanDomain = normalizeDomainForSafetyCheck(domain);
    if (!cleanDomain) {
        return { blocked: false, reason: null, matchedTerm: null, source: null };
    }

    const sld = cleanDomain.split('.')[0] || cleanDomain;
    const tokens = sld.split('-').filter(Boolean);

    // 1. Always enforce custom excluded patterns (even if built-in trademark list is toggled off)
    if (Array.isArray(options.excludedPatterns) && options.excludedPatterns.length > 0) {
        for (const rawPattern of options.excludedPatterns) {
            const pattern = normalizeDomainForSafetyCheck(String(rawPattern || ''));
            if (!pattern) continue;
            if (cleanDomain === pattern || sld === pattern || cleanDomain.includes(pattern)) {
                return {
                    blocked: true,
                    matchedTerm: pattern,
                    source: 'custom',
                    reason: `Matches custom exclusion "${pattern}"`,
                };
            }
        }
    }

    // 2. Enforce built-in trademark & unsafe-domain guard unless explicitly disabled
    if (options.skipTrademarks !== false) {
        for (const term of SUBSTRING_TRADEMARK_BLOCKLIST) {
            if (sld.includes(term)) {
                return {
                    blocked: true,
                    matchedTerm: term,
                    source: 'trademark',
                    reason: `Matches trademark/safety term "${term}"`,
                };
            }
        }

        for (const term of EXACT_TOKEN_TRADEMARK_BLOCKLIST) {
            if (sld === term || tokens.includes(term)) {
                return {
                    blocked: true,
                    matchedTerm: term,
                    source: 'trademark',
                    reason: `Matches trademark/safety token "${term}"`,
                };
            }
        }
    }

    return { blocked: false, reason: null, matchedTerm: null, source: null };
}
