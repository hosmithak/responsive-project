const { OpenAI } = require('openai');

// Initialize OpenAI client with Groq configuration
const client = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: 'https://api.groq.com/openai/v1',
});

/**
 * Refines a raw answer from the Content Library using an LLM.
 * 
 * @param {string} question - The original RFP question
 * @param {string} rawAnswer - The raw answer retrieved from the database
 * @returns {Promise<string>} - The refined, professional answer
 */
async function refineAnswer(question, rawAnswer) {
    if (!rawAnswer) return '';

    // If API key is missing, fallback gracefully
    if (!process.env.GROQ_API_KEY) {
        console.warn('LLM Service: GROQ_API_KEY missing. Falling back to raw answer.');
        return rawAnswer;
    }

    try {
        const response = await client.chat.completions.create({
            model: 'llama3-8b-8192', // Efficient and high-quality for refinement
            messages: [
                {
                    role: 'system',
                    content: `You are an expert RFP response writer.
Your task is to refine the provided base answer into a professional enterprise-ready response.

STRICT RULES:
1. Provide ONLY the answer content.
2. ABSOLUTELY NO introductory phrases (e.g., "Based on the document...", "The answer is...", "Refined Answer:").
3. ABSOLUTELY NO meta-commentary or conversational filler.
4. Maintain a formal, concise, and direct tone.
5. If the answer contains specific metrics or dates, preserve them exactly.
6. Output raw text only.`
                },
                {
                    role: 'user',
                    content: `Question: ${question}\nBase Answer: ${rawAnswer}\nRefined Answer:`
                }
            ],
            temperature: 0.3, // Keep it relatively deterministic
            max_tokens: 500,
        });

        const refined = response.choices[0]?.message?.content?.trim();
        return refined || rawAnswer;

    } catch (error) {
        console.error('LLM Refinement Error:', error.message);
        // Silently fallback to raw answer to ensure system reliability
        return rawAnswer;
    }
}

/**
 * Extracts questions from raw RFP text using an LLM.
 * 
 * @param {string} text - Raw text from an RFP document
 * @returns {Promise<string[]>} - Array of extracted question strings
 */
async function extractQuestions(text) {
    if (!text || text.trim().length < 20) return [];

    if (!process.env.GROQ_API_KEY) {
        console.warn('LLM Service: GROQ_API_KEY missing for extraction.');
        return [];
    }

    try {
        const response = await client.chat.completions.create({
            model: 'llama3-70b-8192', // Use a larger model for better extraction accuracy
            messages: [
                {
                    role: 'system',
                    content: `You are an expert RFP analyst. 
Your task is to extract clear, individual questions or requirements from the provided RFP text.
- Extract ONLY the questions or requirements that a vendor needs to answer.
- Clean up any leading numbers, bullets, or noise.
- Maintain the original meaning of each question.
- If a line is a statement or context, ignore it.
- Return the results as a JSON array of strings.
- Only return the JSON array, no other text.`
                },
                {
                    role: 'user',
                    content: `RFP Text:\n${text.slice(0, 8000)}\n\nExtracted Questions (JSON Array):`
                }
            ],
            temperature: 0.1,
            response_format: { type: 'json_object' }
        });

        const content = response.choices[0]?.message?.content;
        if (!content) return [];

        const parsed = JSON.parse(content);
        // Look for common keys if the LLM didn't return a pure array
        const questions = Array.isArray(parsed) ? parsed : (parsed.questions || parsed.requirements || []);

        return Array.isArray(questions) ? questions.map(q => q.trim()).filter(q => q.length > 5) : [];

    } catch (error) {
        console.error('LLM Extraction Error:', error.message);
        return [];
    }
}

module.exports = {
    refineAnswer,
    extractQuestions
};
