/**
 * openaiClient.js
 * -----------------------------------------------------------------------------
 * Single shared OpenAI client used everywhere in the app for both chat
 * completions and embeddings. Replaces the previous Groq + Xenova split.
 *
 * Public API:
 *   chatComplete({ system, user, messages, temperature, max_tokens, json })
 *   embed(text)                       → number[]   (3072-dim by default)
 *   safeParseJSON(rawText)            → object | array | null
 *   sleep(ms)                         → Promise<void>
 *
 * Both wrappers handle:
 *   - Missing API key → graceful failure (returns null / empty array, NEVER
 *     throws). Callers already treat null as "no answer" and skip persisting.
 *   - 429 rate-limit → up to 2 retries with the wait time the API recommends
 *     (OpenAI rarely throttles a paid tier — this is a safety net).
 *   - Network/transient errors → 1 retry then give up.
 */

const { OpenAI } = require('openai');

const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';
const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-large';

let cachedClient = null;
function getClient() {
    if (cachedClient) return cachedClient;
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
        console.warn('[openaiClient] OPENAI_API_KEY is not set — LLM calls will return null.');
        return null;
    }
    cachedClient = new OpenAI({ apiKey });
    return cachedClient;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeParseJSON(text) {
    if (typeof text !== 'string') return null;
    const cleaned = text
        .replace(/```json\s*/gi, '')
        .replace(/```\s*/gi, '')
        .trim();
    try {
        return JSON.parse(cleaned);
    } catch {
        return null;
    }
}

/**
 * Run a chat completion. Returns the message string (or null on failure).
 *
 * @param {object} opts
 * @param {string} [opts.system]      Convenience: system prompt as a string.
 * @param {string} [opts.user]        Convenience: user prompt as a string.
 * @param {Array}  [opts.messages]    Full messages array (overrides system+user when provided).
 * @param {number} [opts.temperature] Default 0 for deterministic answers.
 * @param {number} [opts.max_tokens]  Default 800.
 * @param {boolean} [opts.json]       If true, asks for `response_format: { type: 'json_object' }`.
 * @param {string} [opts.model]       Override the model.
 * @param {number} [opts.maxRetries]  Default 2.
 */
async function chatComplete(opts = {}) {
    const client = getClient();
    if (!client) return null;

    const {
        system,
        user,
        messages,
        temperature = 0,
        max_tokens = 800,
        json = false,
        model = CHAT_MODEL,
        maxRetries = 2,
    } = opts;

    const finalMessages =
        messages ||
        [
            ...(system ? [{ role: 'system', content: system }] : []),
            ...(user ? [{ role: 'user', content: user }] : []),
        ];

    if (finalMessages.length === 0) return null;

    let attempt = 0;
    while (attempt <= maxRetries) {
        try {
            const response = await client.chat.completions.create({
                model,
                messages: finalMessages,
                temperature,
                max_tokens,
                ...(json ? { response_format: { type: 'json_object' } } : {}),
            });
            return response.choices?.[0]?.message?.content ?? null;
        } catch (err) {
            const status = err?.status || err?.response?.status;
            const isRateLimit = status === 429;
            const isTransient = status === 500 || status === 502 || status === 503;

            if (!isRateLimit && !isTransient) {
                console.error('[openaiClient.chatComplete] non-retriable error:', err.message);
                return null;
            }
            if (attempt === maxRetries) {
                console.error(`[openaiClient.chatComplete] gave up after ${maxRetries} retries:`, err.message);
                return null;
            }
            // Honour Retry-After if present, else exponential back-off
            const retryAfterSec = parseInt(err?.headers?.['retry-after'] || '0', 10);
            const waitMs = retryAfterSec > 0
                ? retryAfterSec * 1000
                : Math.min(1500 * Math.pow(2, attempt), 8000);
            console.warn(`[openaiClient.chatComplete] ${status} — waiting ${waitMs}ms before retry ${attempt + 1}/${maxRetries}`);
            await sleep(waitMs);
            attempt++;
        }
    }
    return null;
}

/**
 * Embed a single string. Returns a number[] (3072 dims with the default model)
 * or [] if the call fails / the API key is missing.
 */
async function embed(text) {
    const client = getClient();
    if (!client) return [];
    if (!text || typeof text !== 'string' || text.trim().length === 0) return [];

    try {
        const response = await client.embeddings.create({
            model: EMBED_MODEL,
            input: text,
        });
        return response.data?.[0]?.embedding || [];
    } catch (err) {
        console.error('[openaiClient.embed] failed:', err.message);
        return [];
    }
}

module.exports = {
    chatComplete,
    embed,
    safeParseJSON,
    sleep,
    CHAT_MODEL,
    EMBED_MODEL,
};
