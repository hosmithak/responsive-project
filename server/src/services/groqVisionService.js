const GROQ_BASE = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
const GROQ_TEXT_MODEL = "llama-3.1-8b-instant";

const authHeaders = () => ({
    "Content-Type": "application/json",
    "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function safeParseJSON(text) {
    const clean = text
        .replace(/```json\s*/gi, "")
        .replace(/```\s*/gi, "")
        .trim();
    try {
        return JSON.parse(clean);
    } catch {
        return null;
    }
}

async function callGroqWithRetry(body, maxRetries = 5) {
    let attempt = 0;
    while (attempt <= maxRetries) {
        try {
            const response = await fetch(GROQ_BASE, {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify(body),
            });

            if (response.ok) return response;

            const errText = await response.text();
            let errJson;
            try { errJson = JSON.parse(errText); } catch { errJson = null; }

            const errMsg = errJson?.error?.message || errText || "";
            const isRateLimit =
                errJson?.error?.code === "rate_limit_exceeded" ||
                errMsg.includes("rate_limit_exceeded") ||
                errMsg.includes("Rate limit");

            if (errMsg.includes("Request too large") || errMsg.includes("too large")) {
                console.warn("⚠️ Groq: request too large, skipping this chunk.");
                return null;
            }

            if (!isRateLimit || attempt === maxRetries) {
                console.error(" Groq Error (non-retriable):", errMsg.slice(0, 200));
                return null;
            }

            const waitMatch = errMsg.match(/try again in\s+([\d.]+)s/i);
            const waitSec = waitMatch ? parseFloat(waitMatch[1]) : 15;
            const waitMs = Math.ceil(waitSec * 1000) + 500;

            console.log(`⏳ Rate limited. Waiting ${(waitMs / 1000).toFixed(1)}s before retry ${attempt + 1}/${maxRetries}…`);
            await sleep(waitMs);
            attempt++;
        } catch (error) {
            console.error("Groq Fetch Error:", error);
            if (attempt === maxRetries) return null;
            await sleep(2000);
            attempt++;
        }
    }
    return null;
}

const extractStructuredFromImage = async (imageBuffer, mimeType = "image/png") => {
    try {
        const base64Image = imageBuffer.toString("base64");

        const response = await callGroqWithRetry({
            model: GROQ_VISION_MODEL,
            messages: [
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: "You are an expert document OCR system. Extract ALL text content from this image exactly as it appears. Return ONLY valid JSON:\n\n{\"textBlocks\": [\"each piece of readable text\"], \"tables\": [\"Header1 | Header2\\nVal1 | Val2\"], \"imageDescriptions\": [\"data chart descriptions with values\"]}\n\nCRITICAL RULES:\n1. textBlocks: Extract EVERY readable word exactly as written. For infographics with labeled items (e.g. numbered lists like '10 Elements'), extract EACH item individually with its number, like: \"1. Purpose Statement\", \"2. Scope Of Application\". Do NOT describe the layout — extract the ACTUAL TEXT.\n2. For numbered/bulleted lists: return each item as a separate string in the array.\n3. tables: Extract rows with | separators. Include ALL rows.\n4. imageDescriptions: ONLY for data charts with no text alternative.\n5. Return ONLY JSON. No markdown wrapping.",
                        },
                        {
                            type: "image_url",
                            image_url: { url: `data:${mimeType};base64,${base64Image}` },
                        },
                    ],
                },
            ],
            temperature: 0.1,
            max_tokens: 2048,
        });

        if (!response) {
            return { textBlocks: [], tables: [], imageDescriptions: [] };
        }

        const data = await response.json();
        const raw = data.choices?.[0]?.message?.content || "";
        const parsed = safeParseJSON(raw);

        if (!parsed) {
            return {
                textBlocks: raw.trim().length > 20 ? [raw.trim()] : [],
                tables: [],
                imageDescriptions: [],
            };
        }

        return {
            textBlocks: (parsed.textBlocks || []).filter((t) => t?.trim().length > 5),
            tables: (parsed.tables || []).filter((t) => t?.trim().length > 10),
            imageDescriptions: (parsed.imageDescriptions || []).filter((t) => t?.trim().length > 10),
        };
    } catch (error) {
        console.error(" Groq Vision Exception:", error.message);
        return { textBlocks: [], tables: [], imageDescriptions: [] };
    }
};

const extractTablesFromText = async (rawText) => {
    try {
        if (!rawText || rawText.trim().length < 30) return { tables: [], imageDescriptions: [] };

        const allTables = [];
        const WINDOW = 3500;
        const windows = [];
        for (let i = 0; i < rawText.length; i += WINDOW) {
            windows.push(rawText.slice(i, i + WINDOW));
        }

        for (let idx = 0; idx < windows.length; idx++) {
            const window = windows[idx];
            const hasTableHints = /(\|\s*\w|\t\w.*\t|\s{3,}\w.*\s{3,}\w|S\.No|Sr\.No|Sl\.No|Name\s+\||\d+\s+\|\s+\d+)/i.test(window);

            if (!hasTableHints) {
                const wordCount = window.split(/\s+/).length;
                const numberCount = (window.match(/\d/g) || []).length;
                if (numberCount / wordCount < 0.05) continue;
            }

            if (idx > 0) await sleep(2000);

            const response = await callGroqWithRetry({
                model: GROQ_TEXT_MODEL,
                messages: [
                    {
                        role: "system",
                        content: `You are a document table extractor. Analyze the text and extract ALL tables you can find.
Return ONLY valid JSON:
{"tables": ["Header1 | Header2 | Header3\\nVal1 | Val2 | Val3\\nVal4 | Val5 | Val6"]}

Rules:
- Use pipe | to separate columns.
- Use newline to separate rows.
- First row MUST be the column header row.
- If no tables found, return {"tables": []}.`,
                    },
                    {
                        role: "user",
                        content: `Extract all tables from this text:\n\n${window}`,
                    },
                ],
                temperature: 0.1,
            });

            if (!response) continue;

            const data = await response.json();
            const raw = data.choices?.[0]?.message?.content || "";
            const parsed = safeParseJSON(raw);
            allTables.push(...(parsed?.tables || []).filter((t) => t?.trim().length > 10));
        }

        return { tables: allTables, imageDescriptions: [] };
    } catch (error) {
        console.error(" Groq Table Extract Exception:", error.message);
        return { tables: [], imageDescriptions: [] };
    }
};

const extractFactsFromImage = async (imageBuffer, mimeType = "image/png") => {
    try {
        const base64Image = imageBuffer.toString("base64");
        const response = await callGroqWithRetry({
            model: GROQ_VISION_MODEL,
            messages: [
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: "You are a semantic fact extractor for HR documents. Look at this image and extract every piece of factual information as individual, standalone sentences. Return ONLY a JSON array of strings: [\"fact 1\", \"fact 2\", ...].",
                        },
                        {
                            type: "image_url",
                            image_url: { url: `data:${mimeType};base64,${base64Image}` },
                        },
                    ],
                },
            ],
            temperature: 0.1,
            max_tokens: 1024,
        });

        if (!response) return [];
        const data = await response.json();
        const raw = (data.choices?.[0]?.message?.content || "").trim();
        const parsed = safeParseJSON(raw);
        if (Array.isArray(parsed)) {
            return parsed.filter((f) => typeof f === "string" && f.trim().length > 10);
        }
        return [];
    } catch (error) {
        console.error(" extractFactsFromImage Exception:", error.message);
        return [];
    }
};

module.exports = {
    callGroqWithRetry,
    extractStructuredFromImage,
    extractTablesFromText,
    extractFactsFromImage,
    safeParseJSON,
    GROQ_TEXT_MODEL
};
