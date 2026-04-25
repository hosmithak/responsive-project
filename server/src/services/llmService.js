/**
 * llmService.js
 * -----------------------------------------------------------------------------
 * Higher-level helpers built on top of the shared OpenAI client:
 *   - refineAnswer(question, rawAnswer)  — polishes a stored answer.
 *   - extractQuestions(text)             — pulls a JSON array of questions
 *                                          out of free-form RFP text.
 *
 * Previously this file pointed at Groq directly; it now delegates to
 * `openaiClient.chatComplete` so the migration to OpenAI is centralised.
 */

const { chatComplete, safeParseJSON } = require('./openaiClient');

/**
 * Refines a raw answer from the Content Library into a polished response.
 * On any failure the original answer is returned so the caller still has
 * something usable.
 */
async function refineAnswer(question, rawAnswer) {
    if (!rawAnswer) return '';

    const refined = await chatComplete({
        system: `You are an expert RFP response writer.
Your task is to refine the provided base answer into a professional enterprise-ready response.

STRICT RULES:
1. Provide ONLY the answer content.
2. ABSOLUTELY NO introductory phrases (e.g., "Based on the document...", "The answer is...", "Refined Answer:").
3. ABSOLUTELY NO meta-commentary or conversational filler.
4. Maintain a formal, concise, and direct tone.
5. If the answer contains specific metrics or dates, preserve them exactly.
6. Output raw text only.`,
        user: `Question: ${question}\nBase Answer: ${rawAnswer}\nRefined Answer:`,
        temperature: 0.3,
        max_tokens: 500,
    });

    if (!refined) return rawAnswer;
    return refined.trim() || rawAnswer;
}

/**
 * Extract a list of questions / requirements from raw RFP text.
 * Returns [] on any failure.
 */
async function extractQuestions(text) {
    if (!text || text.trim().length < 20) return [];

    const raw = await chatComplete({
        system: `You are an expert RFP analyst.
Your task is to extract clear, individual questions or requirements from the provided RFP text.
- Extract ONLY the questions or requirements that a vendor needs to answer.
- Clean up any leading numbers, bullets, or noise.
- Maintain the original meaning of each question.
- If a line is a statement or context, ignore it.
- Return the result as JSON: { "questions": ["...", "..."] }.
- Only return JSON, no other text.`,
        user: `RFP Text:\n${text.slice(0, 8000)}\n\nExtracted Questions (JSON):`,
        temperature: 0.1,
        json: true,
    });

    if (!raw) return [];
    const parsed = safeParseJSON(raw);
    if (!parsed) return [];
    const questions = Array.isArray(parsed)
        ? parsed
        : (parsed.questions || parsed.requirements || []);
    if (!Array.isArray(questions)) return [];
    return questions
        .map((q) => (typeof q === 'string' ? q.trim() : ''))
        .filter((q) => q.length > 5);
}

module.exports = { refineAnswer, extractQuestions };
