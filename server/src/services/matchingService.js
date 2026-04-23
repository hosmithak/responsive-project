/**
 * Matching Service
 *
 * Provides cosine similarity calculation and best-match lookup
 * against the Content Library embeddings.
 */

/**
 * Compute cosine similarity between two equal-length numeric vectors.
 * Returns a value in [-1, 1]; higher = more similar.
 */
function cosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;

    let dot = 0;
    let magA = 0;
    let magB = 0;

    for (let i = 0; i < vecA.length; i++) {
        dot += vecA[i] * vecB[i];
        magA += vecA[i] * vecA[i];
        magB += vecB[i] * vecB[i];
    }

    const denom = Math.sqrt(magA) * Math.sqrt(magB);
    if (denom === 0) return 0;

    return dot / denom;
}

/**
 * Determine match type and message based on similarity score.
 */
function classifyScore(score) {
    if (score >= 0.75) {
        return { matchType: 'strong' };
    }
    if (score >= 0.5) {
        return { matchType: 'medium', note: 'Partially relevant answer' };
    }
    return { matchType: 'none', message: 'No relevant answer found' };
}

/**
 * Find the best-matching content entry for a given query embedding.
 *
 * @param {number[]} queryEmbedding   – embedding of the user's question
 * @param {Array}    contentList      – array of Content documents (must include embedding, answer, question)
 * @param {number}   topN             – how many top matches to return (default 3)
 * @returns {{ topMatches: Array, best: Object }}
 */
function findBestMatch(queryEmbedding, contentList, topN = 3) {
    if (!contentList || contentList.length === 0) {
        return { topMatches: [], best: null };
    }

    // Score every entry
    const scored = contentList
        .map((entry) => ({
            entry,
            score: cosineSimilarity(queryEmbedding, entry.embedding),
        }))
        .filter((item) => item.entry.embedding && item.entry.embedding.length > 0)
        .sort((a, b) => b.score - a.score);

    const topMatches = scored.slice(0, topN).map(({ entry, score }) => ({
        question: entry.question,
        answer: entry.answer,
        category: entry.category,
        tags: entry.tags,
        confidence: parseFloat(score.toFixed(4)),
        ...classifyScore(score),
    }));

    const best = topMatches[0] || null;

    return { topMatches, best };
}

module.exports = { cosineSimilarity, findBestMatch, classifyScore };
