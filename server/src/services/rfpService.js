const { generateEmbedding } = require('./embeddingService');
const { findBestMatch } = require('./matchingService');
const { refineAnswer } = require('./llmService');
const Content = require('../models/Content');

/**
 * Shared helper — process an array of question strings
 * and return semantic match results for every question in parallel.
 * Includes professional LLM refinement for every match.
 * 
 * @param {string[]} questions - Array of question strings to process
 * @returns {Promise<Object[]>} - Array of processed results
 */
async function processQuestions(questions) {
    if (!questions || !Array.isArray(questions)) return [];

    // 1. Fetch content once, reuse across all questions
    const contentList = await Content.find({}, 'question answer category tags embedding').lean();

    // 2. Process all questions in parallel
    const results = await Promise.all(
        questions.map(async (q) => {
            const trimmed = q.trim();
            if (!trimmed) return null; // skip blank lines

            try {
                // Step A: Find best match from Content Library
                const queryEmbedding = await generateEmbedding(trimmed);
                const { best } = findBestMatch(queryEmbedding, contentList, 1);

                if (!best || best.matchType === 'none') {
                    return {
                        question: trimmed,
                        answer: null,
                        confidence: 0,
                        matchType: 'none',
                        message: 'No relevant answer found',
                    };
                }

                // Step B: Refine the answer using the LLM for a professional tone
                const rawAnswer = best.answer;
                const refinedAnswer = await refineAnswer(trimmed, rawAnswer);

                return {
                    question: trimmed,
                    answer: refinedAnswer, // Refined version is primary
                    rawAnswer: rawAnswer,      // Original version for review
                    confidence: best.confidence,
                    matchType: best.matchType,
                    category: best.category,
                    tags: best.tags,
                    isRefined: true,
                    ...(best.matchType === 'medium' && { note: 'Partially relevant answer' }),
                };
            } catch (err) {
                console.error(`Error processing question "${trimmed}":`, err.message);
                return {
                    question: trimmed,
                    answer: null,
                    confidence: 0,
                    matchType: 'error',
                    message: 'Processing failed',
                };
            }
        })
    );

    return results.filter(Boolean); // remove null (blank lines)
}

module.exports = {
    processQuestions
};
