const { callGroqWithRetry } = require('./groqVisionService');

const GROQ_CHAT_MODEL = "llama-3.3-70b-versatile";

/**
 * Generates an HR knowledge response based on context chunks.
 */
const generateChatResponse = async (context, question, multiDoc = false) => {
    try {
        const systemPrompt = `You are an expert Strategic Response Assistant. Your task is to provide the EXACT, FINAL answer to an RFP question based ONLY on the provided context.

STRICT FORMATTING & CONTENT RULES:
1. Return ONLY the answer text. 
2. ABSOLUTELY NO preambles (e.g., "Based on the documents...", "Here is the answer...").
3. ABSOLUTELY NO source mentions (e.g., "From SM (1) 1.pdf", "Found in multiple documents").
4. ABSOLUTELY NO introductory phrases (e.g., "This information is found in...").
5. If the answer is a list of values (like leave days), return ONLY the values or a clean bulleted list.
6. Use a professional, direct tone.
7. If the context does not contain the answer, respond ONLY: "Information not found in uploaded documents."
8. Strip away any metadata, file names, or table headers from the final output.`;

        const response = await callGroqWithRetry({
            model: GROQ_CHAT_MODEL,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: `DOCUMENT CONTEXT:\n${context}\n\nQUESTION: ${question}` },
            ],
            temperature: 0.0,
            max_tokens: 4096,
        });

        if (!response) return "⚠️ Error: AI model was unable to process the request (likely an API key or connectivity issue). Please check your settings.";

        const data = await response.json();
        if (!data.choices || !data.choices[0]) return "⚠️ Error: AI model returned an empty response. Please try again.";

        return data.choices[0].message.content;
    } catch (error) {
        console.error('Chat generation failed:', error);
        return `⚠️ Error: Chat generation failed due to a server error: ${error.message}`;
    }
};

module.exports = { generateChatResponse };
