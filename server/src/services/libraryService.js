const QAPair = require('../models/QAPair');
const Document = require('../models/Document');
const DocumentChunk = require('../models/DocumentChunk');
const { generateEmbedding } = require('./embeddingService');
const { cosineSimilarity } = require('./matchingService');

/**
 * Hybrid Search Logic
 * 1. Semantic search (vector similarity)
 * 2. Keyword search (regex text match)
 * 3. Merge & Ranking
 */
const hybridSearch = async (query, filters = {}) => {
    if (!query || query.trim() === '') {
        const qas = await QAPair.find(filters).sort({ updatedAt: -1 }).limit(50);
        const docs = await Document.find(filters).sort({ createdAt: -1 }).limit(50);
        return { qas, docs };
    }

    // 1. Generate Embedding
    const queryVector = await generateEmbedding(query);

    // 2. Search Q&A Pairs
    const allQAs = await QAPair.find(filters);
    const qaResults = allQAs.map(item => {
        let score = 0;
        if (queryVector.length > 0 && item.embedding && item.embedding.length > 0) {
            score += cosineSimilarity(queryVector, item.embedding) * 0.7;
        }
        const text = `${item.question} ${item.answer}`.toLowerCase();
        if (text.includes(query.toLowerCase())) {
            score += 0.3;
        }
        return { ...item._doc, score };
    })
        .filter(item => item.score > 0.1)
        .sort((a, b) => b.score - a.score);

    // 3. Search Documents (via Chunks)
    const allChunks = await DocumentChunk.find().populate('documentId');
    const docScores = new Map();

    allChunks.forEach(chunk => {
        if (!chunk.documentId) return;
        let score = 0;
        if (queryVector.length > 0 && chunk.embedding && chunk.embedding.length > 0) {
            score += cosineSimilarity(queryVector, chunk.embedding) * 0.7;
        }
        if (chunk.content.toLowerCase().includes(query.toLowerCase())) {
            score += 0.3;
        }
        const docId = chunk.documentId._id.toString();
        if (!docScores.has(docId) || score > docScores.get(docId).score) {
            docScores.set(docId, { doc: chunk.documentId, score });
        }
    });

    const docResults = Array.from(docScores.values())
        .filter(item => item.score > 0.1)
        .sort((a, b) => b.score - a.score)
        .map(item => ({ ...item.doc._doc, score: item.score }));

    return { qas: qaResults, docs: docResults };
};

const updateUsage = async (id, type) => {
    if (type === 'qa') {
        return await QAPair.findByIdAndUpdate(id, { $inc: { usageCount: 1 } }, { new: true });
    } else {
        return await Document.findByIdAndUpdate(id, { $inc: { usageCount: 1 } }, { new: true });
    }
};

const updateRating = async (id, type, rating) => {
    if (type === 'qa') {
        return await QAPair.findByIdAndUpdate(id, { rating }, { new: true });
    } else {
        return await Document.findByIdAndUpdate(id, { rating }, { new: true });
    }
};

module.exports = {
    hybridSearch,
    updateUsage,
    updateRating
};
