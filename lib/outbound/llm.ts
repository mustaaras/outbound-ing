/**
 * Zero-dependency multi-provider LLM client supporting free-tier APIs & local Ollama.
 *
 * Priority order (overridable via OUTBOUND_LLM_PROVIDER):
 *  1. gemini     (GEMINI_API_KEY)
 *  2. groq       (GROQ_API_KEY — with auto-fallback to llama-3.1-8b-instant on 429)
 *  3. openrouter (OPENROUTER_API_KEY)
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
    model: string;
    apiKey?: string;
    baseUrl?: string;
}

const GROQ_FALLBACK_MODEL = 'llama-3.1-8b-instant';
const GROQ_COOLDOWN_MS = 10 * 60 * 1000;

const globalForLlm = globalThis as unknown as {
    __outboundingLlmStats?: LlmRuntimeStats;
    __outboundingGroqCooldownUntil?: number;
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

function recordFailure(error: string, isRateLimit = false): void {
    const s = getStatsRef();
    s.fallbacks++;
    if (isRateLimit) s.rateLimits++;
    s.lastError = error.replace(/\s+/g, ' ').trim().slice(0, 220);
}

function resolveProviderConfig(): ProviderConfig | null {
    const forced = (process.env.OUTBOUND_LLM_PROVIDER || '').trim().toLowerCase() as LlmProvider | '';

    const candidates: Record<LlmProvider, () => ProviderConfig | null> = {
        gemini: () => {
            const apiKey = (process.env.GEMINI_API_KEY || '').trim();
            if (!apiKey) return null;
            return {
                provider: 'gemini',
                model: (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim(),
                apiKey,
            };
        },
        groq: () => {
            const apiKey = (process.env.GROQ_API_KEY || '').trim();
            if (!apiKey) return null;
            return {
                provider: 'groq',
                model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
                apiKey,
                baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
            };
        },
        openrouter: () => {
            const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
            if (!apiKey) return null;
            return {
                provider: 'openrouter',
                model: (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free').trim(),
                apiKey,
                baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
            };
        },
        openai: () => {
            const apiKey = (process.env.OPENAI_API_KEY || '').trim();
            if (!apiKey) return null;
            return {
                provider: 'openai',
                model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
                apiKey,
                baseUrl: 'https://api.openai.com/v1/chat/completions',
            };
        },
        ollama: () => {
            const url = (process.env.OLLAMA_API_URL || '').trim().replace(/\/+$/, '');
            if (!url || url.includes('//ollama')) return null;
            return {
                provider: 'ollama',
                model: (process.env.OLLAMA_PUBLIC_MODEL || 'phi4-mini').trim(),
                baseUrl: url,
            };
        },
    };

    if (forced && forced in candidates) {
        return candidates[forced]();
    }

    const order: LlmProvider[] = ['gemini', 'groq', 'openrouter', 'openai', 'ollama'];
    for (const p of order) {
        const cfg = candidates[p]();
        if (cfg) return cfg;
    }

    return null;
}

export function getConfiguredLlmInfo(): LlmInfo | null {
    const cfg = resolveProviderConfig();
    if (!cfg) return null;
    return { provider: cfg.provider, model: cfg.model };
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
        const text = data?.choices?.[0]?.message?.content?.trim();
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

export async function generateLlmText(prompt: string, opts: LlmOptions = {}): Promise<string | null> {
    const cfg = resolveProviderConfig();
    if (!cfg) return null;

    const stats = getStatsRef();
    stats.calls++;

    const timeoutMs = Math.max(3000, opts.timeoutMs ?? Number(process.env.OUTBOUND_LLM_TIMEOUT_MS) ?? 25000);
    const maxTokens = opts.maxTokens ?? 700;
    const temperature = opts.temperature ?? 0.5;

    // Groq: smart 429 retry + automatic fallback to llama-3.1-8b-instant (500k tokens/day free)
    if (cfg.provider === 'groq') {
        const primaryCooling = (globalForLlm.__outboundingGroqCooldownUntil || 0) > Date.now();
        const hasFallback = cfg.model !== GROQ_FALLBACK_MODEL;
        const modelsToTry = primaryCooling && hasFallback
            ? [GROQ_FALLBACK_MODEL]
            : [cfg.model, ...(hasFallback ? [GROQ_FALLBACK_MODEL] : [])];

        let sawRateLimit = false;
        let lastErr = '';

        for (let i = 0; i < modelsToTry.length; i++) {
            const model = modelsToTry[i];
            const res = await callOpenAiCompatible(cfg, model, prompt, opts, timeoutMs, maxTokens, temperature);
            if (res.ok) {
                recordSuccess(cfg.provider, model);
                return res.text;
            }
            lastErr = res.error;
            console.error(`[Outbound LLM] ${res.error}`);

            if (res.status === 429) {
                sawRateLimit = true;
                stats.rateLimits++;
                if (model === cfg.model && hasFallback) {
                    // Cool down primary model for 10 min so parallel bursts go straight to fast fallback
                    globalForLlm.__outboundingGroqCooldownUntil = Date.now() + GROQ_COOLDOWN_MS;
                    console.warn(`[Outbound LLM] Groq ${model} rate-limited — falling back to ${GROQ_FALLBACK_MODEL}.`);
                    await new Promise((r) => setTimeout(r, 800));
                    continue;
                }
                // One short retry on final fallback model for per-minute RPM spikes
                if (i === modelsToTry.length - 1) {
                    await new Promise((r) => setTimeout(r, 1500));
                    const retryRes = await callOpenAiCompatible(cfg, model, prompt, opts, timeoutMs, maxTokens, temperature);
                    if (retryRes.ok) {
                        recordSuccess(cfg.provider, model);
                        return retryRes.text;
                    }
                    lastErr = retryRes.error;
                }
            }
        }

        // Only increment fallback counter (rateLimits already incremented above if sawRateLimit)
        stats.fallbacks++;
        stats.lastError = lastErr.replace(/\s+/g, ' ').trim().slice(0, 220);
        if (!sawRateLimit && !stats.lastError) {
            stats.lastError = 'Groq request failed';
        }
        return null;
    }

    if (cfg.provider === 'openrouter' || cfg.provider === 'openai') {
        const res = await callOpenAiCompatible(cfg, cfg.model, prompt, opts, timeoutMs, maxTokens, temperature);
        if (res.ok) {
            recordSuccess(cfg.provider, cfg.model);
            return res.text;
        }
        console.error(`[Outbound LLM] ${res.error}`);
        recordFailure(res.error, res.status === 429);
        return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        if (cfg.provider === 'gemini') {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey || '')}`;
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
                const msg = `Gemini error ${res.status}: ${(await res.text().catch(() => '')).slice(0, 250)}`;
                console.error(`[Outbound LLM] ${msg}`);
                recordFailure(msg, res.status === 429);
                return null;
            }
            const data = await res.json();
            const text = data?.candidates?.[0]?.content?.parts
                ?.map((p: { text?: string }) => p.text || '')
                .join('')
                .trim();
            if (!text) {
                recordFailure('Gemini returned empty text');
                return null;
            }
            recordSuccess(cfg.provider, cfg.model);
            return text;
        }

        // Ollama
        const combinedPrompt = opts.system ? `${opts.system}\n\n${prompt}` : prompt;
        const res = await fetch(`${cfg.baseUrl}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: cfg.model,
                prompt: combinedPrompt,
                stream: false,
                ...(opts.json ? { format: 'json' } : {}),
                options: { temperature, num_predict: maxTokens },
            }),
            signal: controller.signal,
        });
        if (!res.ok) {
            const msg = `Ollama error ${res.status}: ${(await res.text().catch(() => '')).slice(0, 250)}`;
            console.error(`[Outbound LLM] ${msg}`);
            recordFailure(msg, res.status === 429);
            return null;
        }
        const data = await res.json();
        const text = data?.response?.trim();
        if (!text) {
            recordFailure('Ollama returned empty text');
            return null;
        }
        recordSuccess(cfg.provider, cfg.model);
        return text;
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Outbound LLM] ${cfg.provider} request failed:`, msg);
        recordFailure(`${cfg.provider} failed: ${msg}`);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function stripJsonFences(raw: string): string {
    let cleaned = raw.trim();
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
