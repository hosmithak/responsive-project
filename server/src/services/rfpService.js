const { extractTextFromPDF } = require('./pdfTextExtractor');
const { callGroqWithRetry, safeParseJSON, GROQ_TEXT_MODEL } = require('./groqVisionService');

/**
 * Clean a question string by removing numbering and extra whitespace.
 */
function cleanQuestion(q) {
    return q
        .replace(/^(\d+\.|[a-z]\.|[ivx]+\.)\s+/i, '') // Remove numbering (1., a., i.)
        .replace(/\s{2,}/g, ' ')                      // Extra whitespace
        .trim();
}

/**
 * Use LLM to extract questions from raw text.
 */
async function extractQuestionsFromText(text) {
    if (!text || text.trim().length < 10) return [];

    try {
        // We might need to chunk if text is very long, but for now we'll send a large window
        const window = text.slice(0, 15000); 

        const response = await callGroqWithRetry({
            model: GROQ_TEXT_MODEL,
            messages: [
                {
                    role: "system",
                    content: `You are an expert RFP analyzer. Your task is to identify and extract all unique questions from the provided document text. 
                    
                    RULES:
                    1. Return ONLY a valid JSON array of strings: ["Question 1", "Question 2"].
                    2. Ignore headers, footers, page numbers, and decorative text.
                    3. Do not include answers or multiple choice options, just the questions themselves.
                    4. If a question is split across lines, combine it into one.
                    5. Clean the questions (remove numbering like '1.' or 'a.').
                    6. Return ONLY the JSON array. No markdown, no preamble.`
                },
                {
                    role: "user",
                    content: `Extract questions from this RFP text:\n\n${window}`
                }
            ],
            temperature: 0.1
        });

        if (!response) return [];

        const data = await response.json();
        const raw = data.choices?.[0]?.message?.content || "[]";
        const parsed = safeParseJSON(raw);

        if (Array.isArray(parsed)) {
            // Clean and deduplicate
            const cleaned = parsed.map(cleanQuestion).filter(q => q.length > 5);
            return [...new Set(cleaned)];
        }

        return [];
    } catch (error) {
        console.error('Extraction service failed:', error);
        return [];
    }
}

module.exports = { extractQuestionsFromText, cleanQuestion };
