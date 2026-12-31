/**
 * Zero-dependency multi-provider LLM client with automatic free-model rotation,
 * live /models discovery, per-provider RPM pacing, and cross-provider quota spillover.
 *
 * Default cascade order (overridable via OUTBOUND_LLM_PROVIDER as preferred primary):
 *  1. gemini     (GEMINI_API_KEY — active Flash models + live /v1beta/models fallback)
 *  2. openrouter (OPENROUTER_API_KEY — strictly :free models + openrouter/free router)
 *  3. groq       (GROQ_API_KEY — live /openai/v1/models + free-tier model rotation)
 *  4. openai     (OPENAI_API_KEY)
 *  5. ollama     (OLLAMA_API_URL, skipping dead "//ollama" service URLs)
 */

export type LlmProvider = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'ollama';

export interface LlmInfo {
    provider: LlmProvider;
    model: string;
}

export interface LlmRuntimeStats {
    calls: number;
    successes: number;
    fallbacks: number;
    rateLimits: number;
    lastModelUsed: string | null;
    lastError: string | null;
    lastSuccessAt: string | null;
}

export interface LlmOptions {
    system?: string;
    json?: boolean;
    timeoutMs?: number;
    maxTokens?: number;
    temperature?: number;
}

interface ProviderConfig {
    provider: LlmProvider;
    primaryModel: string;
    apiKey?: string;
    baseUrl?: string;
}

interface DiscoveredCacheEntry {
    models: string[];
    fetchedAt: number;
}

const DISCOVERY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const SHORT_RATE_LIMIT_COOLDOWN_MS = 3 * 60 * 1000; // 3 min for RPM/upstream congestion
const DAILY_QUOTA_COOLDOWN_MS = 60 * 60 * 1000; // 60 min for RPD/TPD exhaustion
const DEAD_MODEL_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours for 400/403/404 retired/restricted models
const TRANSIENT_ERROR_COOLDOWN_MS = 2 * 60 * 1000; // 2 min for 5xx/timeouts
const MAX_MODELS_PER_PROVIDER_ATTEMPT = 3;

const PROVIDER_MIN_GAP_MS: Record<LlmProvider, number> = {
    gemini: 3800,     // ~15 RPM free-tier safe pacing
    openrouter: 3200, // <20 RPM OpenRouter :free safe pacing
    groq: 3200,       // ~18 RPM Groq free-tier safe pacing
    openai: 250,
    ollama: 100,
};

const GEMINI_STATIC_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
];

const OPENROUTER_STATIC_FREE_MODELS = [
    'openrouter/free',
    'google/gemma-3-27b-it:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'qwen/qwen3-32b:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
    'nvidia/llama-3.1-nemotron-nano-8b-v1:free',
];

const GROQ_STATIC_MODELS = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
];

const globalForLlm = globalThis as unknown as {
    __outboundingLlmStats?: LlmRuntimeStats;
    __outboundingModelCooldowns?: Map<string, number>;
    __outboundingProviderCooldowns?: Map<LlmProvider, number>;
    __outboundingDiscoveredModels?: Map<LlmProvider, DiscoveredCacheEntry>;
    __outboundingNextSlotByProvider?: Map<LlmProvider, number>;
};

function getStatsRef(): LlmRuntimeStats {
    if (!globalForLlm.__outboundingLlmStats) {
        globalForLlm.__outboundingLlmStats = {
            calls: 0,
            successes: 0,
            fallbacks: 0,
            rateLimits: 0,
            lastModelUsed: null,
            lastError: null,
            lastSuccessAt: null,
        };
    }
    return globalForLlm.__outboundingLlmStats;
}

function getModelCooldowns(): Map<string, number> {
    if (!globalForLlm.__outboundingModelCooldowns) {
        globalForLlm.__outboundingModelCooldowns = new Map();
    }
    return globalForLlm.__outboundingModelCooldowns;
}

function getProviderCooldowns(): Map<LlmProvider, number> {
    if (!globalForLlm.__outboundingProviderCooldowns) {
        globalForLlm.__outboundingProviderCooldowns = new Map();
    }
    return globalForLlm.__outboundingProviderCooldowns;
}

function getDiscoveredCache(): Map<LlmProvider, DiscoveredCacheEntry> {
    if (!globalForLlm.__outboundingDiscoveredModels) {
        globalForLlm.__outboundingDiscoveredModels = new Map();
    }
    return globalForLlm.__outboundingDiscoveredModels;
}

function getNextSlotMap(): Map<LlmProvider, number> {
    if (!globalForLlm.__outboundingNextSlotByProvider) {
        globalForLlm.__outboundingNextSlotByProvider = new Map();
    }
    return globalForLlm.__outboundingNextSlotByProvider;
}

export function getLlmStats(): LlmRuntimeStats {
    return { ...getStatsRef() };
}

function recordSuccess(provider: string, model: string): void {
    const s = getStatsRef();
    s.successes++;
    s.lastModelUsed = `${provider}:${model}`;
    s.lastError = null;
    s.lastSuccessAt = new Date().toISOString();
}

export function isAllowedOpenRouterModel(
    model: string,
    allowPaid = process.env.OPENROUTER_ALLOW_PAID === 'true',
): boolean {
    const clean = (model || '').trim();
    if (!clean) return false;
    if (allowPaid) return true;
    return clean === 'openrouter/free' || clean.endsWith(':free');
}

export function rankFreeModels(ids: string[]): string[] {
    const excludeRe = /(vision|-vl-|embed|moderation|guard|safeguard|audio|whisper|tts|playai|flux|sdxl|image)/i;
    const filtered = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean))).filter(
        (id) => !excludeRe.test(id),
    );

    const scoreModel = (id: string): number => {
        const lower = id.toLowerCase();
        if (lower === 'openrouter/free') return 1000;
        let score = 50;
        if (/llama-3\.3-70b|gpt-oss-120b|qwen3-(?:32b|30b|235b)|qwen-2\.5-72b|gemma-3-27b|deepseek-chat|deepseek-v3/.test(lower)) {
            score += 90;
        } else if (/qwen|gemma|llama-3|mistral-small|nemotron|gpt-oss-20b|glm-4/.test(lower)) {
            score += 60;
        }
        if (/(?:^|[-:/])(?:1b|1\.5b|2b|3b)(?:[-:]|$)/.test(lower)) {
            score -= 40;
        }
        if (/thinking|r1/.test(lower)) {
            score -= 15; // Reasoning-heavy models sometimes wrap JSON in <think> tags or use extra tokens
        }
        return score;
    };

    return filtered.sort((a, b) => scoreModel(b) - scoreModel(a));
}

function buildProviderCandidates(): Record<LlmProvider, () => ProviderConfig | null> {
    return {
        gemini: () => {
            const apiKey = (process.env.GEMINI_API_KEY || '').trim();
            if (!apiKey) return null;
            const envModel = (process.env.GEMINI_MODEL || '').trim();
            // Avoid retired gemini-2.0-flash default even if left over in old configs
            const primaryModel =
                envModel && envModel !== 'gemini-2.0-flash'
                    ? envModel
                    : GEMINI_STATIC_MODELS[0];
            return {
                provider: 'gemini',
                primaryModel,
                apiKey,
            };
        },
        openrouter: () => {
            const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
            if (!apiKey) return null;
            const envModel = (process.env.OPENROUTER_MODEL || '').trim();
            const primaryModel =
                envModel && isAllowedOpenRouterModel(envModel)
                    ? envModel
                    : 'openrouter/free';
            return {
                provider: 'openrouter',
                primaryModel,
                apiKey,
                baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
            };
        },
        groq: () => {
            const apiKey = (process.env.GROQ_API_KEY || '').trim();
            if (!apiKey) return null;
            const envModel = (process.env.GROQ_MODEL || '').trim();
            return {
                provider: 'groq',
                primaryModel: envModel || GROQ_STATIC_MODELS[0],
                apiKey,
                baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
            };
        },
        openai: () => {
            const apiKey = (process.env.OPENAI_API_KEY || '').trim();
            if (!apiKey) return null;
            return {
                provider: 'openai',
                primaryModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
                apiKey,
                baseUrl: 'https://api.openai.com/v1/chat/completions',
            };
        },
        ollama: () => {
            const url = (process.env.OLLAMA_API_URL || '').trim().replace(/\/+$/, '');
            if (!url || url.includes('//ollama')) return null;
            return {
                provider: 'ollama',
                primaryModel: (process.env.OLLAMA_PUBLIC_MODEL || 'phi4-mini').trim(),
                baseUrl: url,
            };
        },
    };
}

function resolveProviderList(): ProviderConfig[] {
    const forced = (process.env.OUTBOUND_LLM_PROVIDER || '').trim().toLowerCase() as LlmProvider | '';
    const candidates = buildProviderCandidates();
    const defaultOrder: LlmProvider[] = ['gemini', 'openrouter', 'groq', 'openai', 'ollama'];

    const orderedNames: LlmProvider[] =
        forced && forced in candidates
            ? [forced, ...defaultOrder.filter((p) => p !== forced)]
            : defaultOrder;

    const list: ProviderConfig[] = [];
    for (const p of orderedNames) {
        const cfg = candidates[p]();
        if (cfg) list.push(cfg);
    }
    return list;
}

export function getConfiguredLlmInfo(): LlmInfo | null {
    const list = resolveProviderList();
    if (list.length === 0) return null;

    const now = Date.now();
    const providerCooldowns = getProviderCooldowns();
    const active = list.find((c) => (providerCooldowns.get(c.provider) || 0) <= now) || list[0];
    return { provider: active.provider, model: active.primaryModel };
}

async function discoverModelsForProvider(cfg: ProviderConfig): Promise<string[]> {
    const cache = getDiscoveredCache();
    const existing = cache.get(cfg.provider);
    if (existing && Date.now() - existing.fetchedAt < DISCOVERY_CACHE_TTL_MS) {
        return existing.models;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
        if (cfg.provider === 'openrouter') {
            const res = await fetch('https://openrouter.ai/api/v1/models', {
                signal: controller.signal,
                headers: { Accept: 'application/json' },
            });
            if (res.ok) {
                const data = (await res.json()) as { data?: Array<{ id?: string }> };
                const freeIds = (data?.data || [])
                    .map((m) => String(m?.id || '').trim())
                    .filter((id) => id.endsWith(':free'));
                const ranked = ['openrouter/free', ...rankFreeModels(freeIds).slice(0, 8)];
                cache.set('openrouter', { models: ranked, fetchedAt: Date.now() });
                return ranked;
            }
        } else if (cfg.provider === 'gemini' && cfg.apiKey) {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`,
                { signal: controller.signal, headers: { Accept: 'application/json' } },
            );
            if (res.ok) {
                const data = (await res.json()) as {
                    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
                };
                const flashIds = (data?.models || [])
                    .filter(
                        (m) =>
                            Array.isArray(m?.supportedGenerationMethods) &&
                            m.supportedGenerationMethods.includes('generateContent'),
                    )
                    .map((m) => String(m?.name || '').replace(/^models\//, '').trim())
                    .filter(
                        (id) =>
                            /^gemini-.*flash/i.test(id) &&
                            !/(tts|image|audio|live|vision|embedding|2\.0-flash)/i.test(id),
                    );
                const scoreGemini = (id: string): number => {
                    if (id === 'gemini-2.5-flash') return 100;
                    if (id === 'gemini-3.8-flash') return 95;
                    if (id === 'gemini-3.6-flash') return 92;
                    if (id === 'gemini-2.5-flash-lite') return 90;
                    if (id === 'gemini-flash-latest') return 88;
                    if (/preview|exp/i.test(id)) return 50;
                    return 75;
                };
                const ranked = Array.from(new Set(flashIds)).sort(
                    (a, b) => scoreGemini(b) - scoreGemini(a),
                );
                if (ranked.length > 0) {
                    cache.set('gemini', { models: ranked, fetchedAt: Date.now() });
                    return ranked;
                }
            }
        } else if (cfg.provider === 'groq' && cfg.apiKey) {
            const res = await fetch('https://api.groq.com/openai/v1/models', {
                signal: controller.signal,
                headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${cfg.apiKey}`,
                },
            });
            if (res.ok) {
                const data = (await res.json()) as { data?: Array<{ id?: string }> };
                const ids = (data?.data || []).map((m) => String(m?.id || '').trim());
                const ranked = rankFreeModels(ids).slice(0, 6);
                if (ranked.length > 0) {
                    cache.set('groq', { models: ranked, fetchedAt: Date.now() });
                    return ranked;
                }
            }
        }
    } catch {
        // Ignore discovery network timeouts and fall back to static lists
    } finally {
        clearTimeout(timer);
    }

    return [];
}

async function getCandidateModelsForProvider(cfg: ProviderConfig): Promise<string[]> {
    const discovered = await discoverModelsForProvider(cfg);
    let pool: string[];

    if (cfg.provider === 'gemini') {
        pool = [cfg.primaryModel, ...discovered, ...GEMINI_STATIC_MODELS];
    } else if (cfg.provider === 'openrouter') {
        pool = [cfg.primaryModel, ...discovered, ...OPENROUTER_STATIC_FREE_MODELS].filter((m) =>
            isAllowedOpenRouterModel(m),
        );
    } else if (cfg.provider === 'groq') {
        pool = [cfg.primaryModel, ...discovered, ...GROQ_STATIC_MODELS];
    } else {
        pool = [cfg.primaryModel];
    }

    const unique = Array.from(new Set(pool.map((m) => m.trim()).filter(Boolean)));
    const now = Date.now();
    const cooldowns = getModelCooldowns();
    const available = unique.filter((m) => (cooldowns.get(`${cfg.provider}:${m}`) || 0) <= now);

    // If all models in this provider are currently cooling down, try the primary once only if provider itself isn't cooling down
    return available.length > 0 ? available : unique.slice(0, 1);
}

async function paceProviderCall(provider: LlmProvider): Promise<void> {
    const minGap = PROVIDER_MIN_GAP_MS[provider] ?? 0;
    if (minGap <= 0) return;

    const slots = getNextSlotMap();
    const now = Date.now();
    const prevNext = slots.get(provider) || 0;
    const scheduledAt = Math.max(now, prevNext);
    slots.set(provider, scheduledAt + minGap);

    const waitMs = scheduledAt - now;
    if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
}

function classifyAndRecordCooldown(
    provider: LlmProvider,
    model: string,
    status: number,
    errorText: string,
): { isRateLimit: boolean; stopProvider: boolean } {
    const now = Date.now();
    const modelCooldowns = getModelCooldowns();
    const providerCooldowns = getProviderCooldowns();
    const key = `${provider}:${model}`;
    const lower = (errorText || '').toLowerCase();

    // Account-level billing/auth/prepay or global daily free-tier exhaustion -> cool down entire provider
    const isProviderWideAuthOrBilling =
        status === 401 ||
        status === 402 ||
        /prepay|billing|api key not valid|invalid api key|insufficient_quota|negative balance|credits/i.test(lower);

    const isOpenRouterAccountDailyCap =
        provider === 'openrouter' &&
        status === 429 &&
        /free-models-per-day|per-day|daily limit/i.test(lower);

    if (isProviderWideAuthOrBilling) {
        providerCooldowns.set(provider, now + DAILY_QUOTA_COOLDOWN_MS);
        modelCooldowns.set(key, now + DAILY_QUOTA_COOLDOWN_MS);
        return { isRateLimit: false, stopProvider: true };
    }

    if (isOpenRouterAccountDailyCap) {
        providerCooldowns.set(provider, now + DAILY_QUOTA_COOLDOWN_MS);
        modelCooldowns.set(key, now + DAILY_QUOTA_COOLDOWN_MS);
        return { isRateLimit: true, stopProvider: true };
    }

    if (status === 429) {
        const isDailyModelCap = /per day|rpd|tpd|requests per day|tokens per day|quota exceeded for metric.*day/i.test(
            lower,
        );
        modelCooldowns.set(
            key,
            now + (isDailyModelCap ? DAILY_QUOTA_COOLDOWN_MS : SHORT_RATE_LIMIT_COOLDOWN_MS),
        );
        return { isRateLimit: true, stopProvider: false };
    }

    if (status === 400 || status === 403 || status === 404) {
        modelCooldowns.set(key, now + DEAD_MODEL_COOLDOWN_MS);
        return { isRateLimit: false, stopProvider: false };
    }

    modelCooldowns.set(key, now + TRANSIENT_ERROR_COOLDOWN_MS);
    return { isRateLimit: false, stopProvider: false };
}

async function callOpenAiCompatible(
    cfg: ProviderConfig,
    model: string,
    prompt: string,
    opts: LlmOptions,
    timeoutMs: number,
    maxTokens: number,
    temperature: number,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const messages: Array<{ role: string; content: string }> = [];
        if (opts.system) messages.push({ role: 'system', content: opts.system });
        messages.push({ role: 'user', content: prompt });

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`,
        };
        if (cfg.provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://outbound.ing';
            headers['X-Title'] = 'outbound.ing';
        }

        const payload: Record<string, unknown> = {
            model,
            messages,
            temperature,
            max_tokens: maxTokens,
        };
        if (opts.json && cfg.provider !== 'openrouter') {
            payload.response_format = { type: 'json_object' };
        }

        const res = await fetch(cfg.baseUrl!, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: controller.signal,
        });
        if (!res.ok) {
            const errBody = (await res.text().catch(() => '')).slice(0, 300);
            return { ok: false, status: res.status, error: `${cfg.provider} ${model} HTTP ${res.status}: ${errBody}` };
        }
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content;
        const text = typeof rawText === 'string' ? rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() : '';
        if (!text) {
            return { ok: false, status: 500, error: `${cfg.provider} ${model} returned empty content` };
        }
        return { ok: true, text };
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, status: 0, error: `${cfg.provider} ${model} failed: ${msg}` };
    } finally {
        clearTimeout(timer);
    }
}

async function callGeminiModel(
    cfg: ProviderConfig,
    model: string,
    prompt: string,
    opts: LlmOptions,
    timeoutMs: number,
    maxTokens: number,
    temperature: number,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey || '')}`;
        const body: Record<string, unknown> = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(opts.json ? { responseMimeType: 'application/json' } : {}),
            },
        };
        if (opts.system) {
            body.systemInstruction = { parts: [{ text: opts.system }] };
        }

        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        if (!res.ok) {
            const errBody = (await res.text().catch(() => '')).slice(0, 280);
            return { ok: false, status: res.status, error: `gemini ${model} HTTP ${res.status}: ${errBody}` };
        }
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text || '')
            .join('')
            .trim();
        if (!text) {
            return { ok: false, status: 500, error: `gemini ${model} returned empty text` };
        }
        return { ok: true, text };
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, status: 0, error: `gemini ${model} failed: ${msg}` };
    } finally {
        clearTimeout(timer);
    }
}

async function callOllamaModel(
    cfg: ProviderConfig,
    model: string,
    prompt: string,
    opts: LlmOptions,
    timeoutMs: number,
    maxTokens: number,
    temperature: number,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const combinedPrompt = opts.system ? `${opts.system}\n\n${prompt}` : prompt;
        const res = await fetch(`${cfg.baseUrl}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model,
                prompt: combinedPrompt,
                stream: false,
                ...(opts.json ? { format: 'json' } : {}),
                options: { temperature, num_predict: maxTokens },
            }),
            signal: controller.signal,
        });
        if (!res.ok) {
            const errBody = (await res.text().catch(() => '')).slice(0, 250);
            return { ok: false, status: res.status, error: `ollama ${model} HTTP ${res.status}: ${errBody}` };
        }
        const data = await res.json();
        const text = typeof data?.response === 'string' ? data.response.trim() : '';
        if (!text) {
            return { ok: false, status: 500, error: `ollama ${model} returned empty text` };
        }
        return { ok: true, text };
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, status: 0, error: `ollama ${model} failed: ${msg}` };
    } finally {
        clearTimeout(timer);
    }
}

export async function generateLlmText(prompt: string, opts: LlmOptions = {}): Promise<string | null> {
    const providers = resolveProviderList();
    if (providers.length === 0) return null;

    const stats = getStatsRef();
    stats.calls++;

    const envTimeout = Number(process.env.OUTBOUND_LLM_TIMEOUT_MS);
    const baseTimeout = opts.timeoutMs ?? (Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : 25000);
    const timeoutMs = Math.max(3000, baseTimeout);
    const maxTokens = opts.maxTokens ?? 700;
    const temperature = opts.temperature ?? 0.5;
    const providerCooldowns = getProviderCooldowns();

    // Try active (non-cooled-down) providers first; if all are cooling down, still try primary once
    const now = Date.now();
    const activeProviders = providers.filter((p) => (providerCooldowns.get(p.provider) || 0) <= now);
    const providersToTry = activeProviders.length > 0 ? activeProviders : providers.slice(0, 1);

    let lastErr = '';

    for (const cfg of providersToTry) {
        const models = (await getCandidateModelsForProvider(cfg)).slice(0, MAX_MODELS_PER_PROVIDER_ATTEMPT);

        for (const model of models) {
            await paceProviderCall(cfg.provider);

            const res =
                cfg.provider === 'gemini'
                    ? await callGeminiModel(cfg, model, prompt, opts, timeoutMs, maxTokens, temperature)
                    : cfg.provider === 'ollama'
                      ? await callOllamaModel(cfg, model, prompt, opts, timeoutMs, maxTokens, temperature)
                      : await callOpenAiCompatible(cfg, model, prompt, opts, timeoutMs, maxTokens, temperature);

            if (res.ok) {
                recordSuccess(cfg.provider, model);
                return res.text;
            }

            lastErr = res.error;
            console.warn(`[Outbound LLM] ${res.error}`);

            const { isRateLimit, stopProvider } = classifyAndRecordCooldown(
                cfg.provider,
                model,
                res.status,
                res.error,
            );
            if (isRateLimit) {
                stats.rateLimits++;
            }
            if (stopProvider) {
                break; // Move immediately to next configured provider
            }
        }
    }

    stats.fallbacks++;
    stats.lastError = (lastErr || 'All configured LLM providers failed')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
    return null;
}

export function stripJsonFences(raw: string): string {
    let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
        cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
    return cleaned;
}
