/**
 * groqVisionService.js
 * -----------------------------------------------------------------------------
 * NOTE: this file is a backwards-compat shim. The original implementation
 * called Groq directly; everything now routes through `openaiClient` (which
 * uses gpt-4o-mini for text and gpt-4o for vision). The exported function
 * names and signatures are preserved so that existing callers
 * (`libraryRoutes`, `sheetClassifierService`, `rfpService`, `answerService`)
 * keep working without per-file edits.
 *
 * If you're writing new code, prefer importing `openaiClient` directly.
 */

const { chatComplete, safeParseJSON, sleep } = require('./openaiClient');

// Kept as exports because `sheetClassifierService` and `rfpService` import
// them by name. The values now point at OpenAI models.
const GROQ_VISION_MODEL = process.env.OPENAI_VISION_MODEL || 'gpt-4o';
const GROQ_TEXT_MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';

/**
 * Backwards-compat wrapper around the old `callGroqWithRetry`. Translates the
 * `{ model, messages, temperature, max_tokens, response_format }` shape into
 * the new `chatComplete` API and returns a Response-like object so callers
 * that did `await response.json()` continue to work.
 *
 * @param {object} body
 * @returns {Promise<{json: () => Promise<{choices: [{message: {content: string}}]}>} | null>}
 */
async function callGroqWithRetry(body, _maxRetries) {
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    if (messages.length === 0) return null;

    const wantsJson =
        body?.response_format?.type === 'json_object' ||
        // Several legacy callers ask for JSON in the prompt itself.
        (messages[0]?.content || '').toLowerCase().includes('json');

    const content = await chatComplete({
        messages,
        temperature: body?.temperature ?? 0,
        max_tokens: body?.max_tokens ?? 800,
        json: wantsJson,
        model: body?.model || GROQ_TEXT_MODEL,
    });

    if (content === null) return null;

    // Mimic the previous fetch Response object so callers that do
    // `const data = await response.json(); data.choices[0].message.content`
    // keep working unchanged.
    return {
        ok: true,
        json: async () => ({
            choices: [{ message: { content } }],
        }),
    };
}

/**
 * Vision OCR — extract text blocks, tables, and image descriptions from an
 * image buffer. Routed through OpenAI gpt-4o (multimodal).
 */
async function extractStructuredFromImage(imageBuffer, mimeType = 'image/png') {
    try {
        const base64Image = imageBuffer.toString('base64');
        const raw = await chatComplete({
            model: GROQ_VISION_MODEL,
            temperature: 0.1,
            max_tokens: 2048,
            json: true,
            messages: [
                {
                    role: 'user',
                    content: [
                        {
                            type: 'text',
                            text: 'Extract ALL text from this image as JSON: {"textBlocks":["..."],"tables":["Header1 | Header2\\nVal1 | Val2"],"imageDescriptions":["..."]}. Rules: textBlocks=every readable word verbatim; tables=rows separated by |; imageDescriptions=only for charts with no text. Return ONLY JSON, no markdown.',
                        },
                        {
                            type: 'image_url',
                            image_url: { url: `data:${mimeType};base64,${base64Image}` },
                        },
                    ],
                },
            ],
        });

        const parsed = safeParseJSON(raw || '');
        if (!parsed) {
            return {
                textBlocks: raw && raw.trim().length > 20 ? [raw.trim()] : [],
                tables: [],
                imageDescriptions: [],
            };
        }
        return {
            textBlocks: (parsed.textBlocks || []).filter((t) => t?.trim().length > 5),
            tables: (parsed.tables || []).filter((t) => t?.trim().length > 10),
            imageDescriptions: (parsed.imageDescriptions || []).filter((t) => t?.trim().length > 10),
        };
    } catch (err) {
        console.error('[extractStructuredFromImage] failed:', err.message);
        return { textBlocks: [], tables: [], imageDescriptions: [] };
    }
}

/**
 * Find tabular data inside raw text by sliding a window over it and asking
 * the LLM to extract any table-like rows. Returns an array of pipe-delimited
 * table strings.
 */
async function extractTablesFromText(rawText) {
    try {
        if (!rawText || rawText.trim().length < 30) {
            return { tables: [], imageDescriptions: [] };
        }

        const WINDOW = 3500;
        const allTables = [];
        for (let i = 0; i < rawText.length; i += WINDOW) {
            const window = rawText.slice(i, i + WINDOW);
            const hasTableHints = /(\|\s*\w|\t\w.*\t|\s{3,}\w.*\s{3,}\w|S\.No|Sr\.No|Sl\.No|Name\s+\||\d+\s+\|\s+\d+)/i.test(window);
            if (!hasTableHints) continue;

            // Gentle pacing between windows so we don't burst against any limit.
            if (i > 0) await sleep(500);

            const raw = await chatComplete({
                system: 'You extract tables from text. Return ONLY valid JSON: {"tables":["Header1 | Header2\\nVal1 | Val2"]}',
                user: `Extract all tables from this text:\n\n${window}`,
                temperature: 0.1,
                json: true,
            });
            const parsed = safeParseJSON(raw || '');
            const tables = (parsed?.tables || []).filter((t) => t?.trim().length > 10);
            allTables.push(...tables);
        }

        return { tables: allTables, imageDescriptions: [] };
    } catch (err) {
        console.error('[extractTablesFromText] failed:', err.message);
        return { tables: [], imageDescriptions: [] };
    }
}

/**
 * Vision — extract every factual claim from an image as a JSON array of
 * standalone sentences.
 */
async function extractFactsFromImage(imageBuffer, mimeType = 'image/png') {
    try {
        const base64Image = imageBuffer.toString('base64');
        const raw = await chatComplete({
            model: GROQ_VISION_MODEL,
            temperature: 0.1,
            max_tokens: 1024,
            json: true,
            messages: [
                {
                    role: 'user',
                    content: [
                        {
                            type: 'text',
                            text: 'Extract every factual statement from this image as standalone sentences. Return ONLY JSON: {"facts":["fact 1","fact 2"]}.',
                        },
                        {
                            type: 'image_url',
                            image_url: { url: `data:${mimeType};base64,${base64Image}` },
                        },
                    ],
                },
            ],
        });
        const parsed = safeParseJSON(raw || '');
        const facts = Array.isArray(parsed)
            ? parsed
            : (parsed?.facts || []);
        return Array.isArray(facts)
            ? facts.filter((f) => typeof f === 'string' && f.trim().length > 10)
            : [];
    } catch (err) {
        console.error('[extractFactsFromImage] failed:', err.message);
        return [];
    }
}

module.exports = {
    extractStructuredFromImage,
    extractTablesFromText,
    extractFactsFromImage,
    callGroqWithRetry,
    safeParseJSON,
    sleep,
    GROQ_TEXT_MODEL,
    GROQ_VISION_MODEL,
};
