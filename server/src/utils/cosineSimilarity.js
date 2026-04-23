/**
 * Calculates the cosine similarity between two vectors.
 * Higher score (up to 1.0) means higher semantic similarity.
 */
const cosineSimilarity = (vecA, vecB) => {
    if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) return 0;

    // Support comparing vectors of different lengths by trimming to the smaller one
    // (though they should both be 384 in this system)
    const len = Math.min(vecA.length, vecB.length);
    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < len; i++) {
        dot += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }

    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
};

module.exports = { cosineSimilarity };
