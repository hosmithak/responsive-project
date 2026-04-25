/**
 * chatServices.js
 * -----------------------------------------------------------------------------
 * Generates an RFP answer from a question + retrieved document context using
 * OpenAI (gpt-4o-mini by default). The previous Groq path has been replaced —
 * see `openaiClient.js` for the shared transport / retry / API-key handling.
 */

const { chatComplete } = require('./openaiClient');

const SYSTEM_PROMPT = `You are an expert Strategic Response Assistant. Your task is to provide the EXACT, FINAL answer to an RFP question based ONLY on the provided context.

STRICT FORMATTING & CONTENT RULES:
1. Return ONLY the answer text.
2. ABSOLUTELY NO preambles (e.g., "Based on the documents...", "Here is the answer...").
3. ABSOLUTELY NO source mentions (e.g., "From SM (1) 1.pdf", "Found in multiple documents").
4. ABSOLUTELY NO introductory phrases (e.g., "This information is found in...").
5. If the answer is a list of values (like leave days), return ONLY the values or a clean bulleted list.
6. Use a professional, direct tone.
7. If the context does not contain the answer, respond ONLY: "Information not found in uploaded documents."
8. Strip away any metadata, file names, or table headers from the final output.`;

/**
 * @param {string} context  Retrieved chunks concatenated into a single block.
 * @param {string} question The RFP question to answer.
 * @returns {Promise<string>} The generated answer, or a clear error sentinel
 *                            (always starts with "⚠️" on failure so callers
 *                            can detect and avoid persisting it).
 */
const generateChatResponse = async (context, question /*, multiDoc */) => {
    if (!context || !question) {
        return '⚠️ Error: Missing context or question for answer generation.';
    }

    const answer = await chatComplete({
        system: SYSTEM_PROMPT,
        user: `DOCUMENT CONTEXT:\n${context}\n\nQUESTION: ${question}`,
        temperature: 0,
        max_tokens: 800,
    });

    if (!answer) {
        return '⚠️ Error: AI model was unable to process the request. Please verify OPENAI_API_KEY and try again.';
    }
    return answer;
};

module.exports = { generateChatResponse };
