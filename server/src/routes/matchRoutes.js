const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getAnswer } = require('../services/answerService');
const { diagnose } = require('../services/hybridSearchService');

/**
 * POST /api/match
 *
 * Unified question-answering endpoint.
 * Uses getAnswer() which now runs the hybrid retriever (vector + BM25 + RRF).
 */
router.post('/', protect, async (req, res) => {
    const { question, parserType } = req.body;

    if (!question || typeof question !== 'string' || !question.trim()) {
        return res.status(400).json({ message: 'Question is required' });
    }

    try {
        const result = await getAnswer(question.trim(), req.user.id, parserType || 'both');

        return res.status(200).json({
            answer: result.answer,
            confidence: result.confidence,
            source: result.source,
            matchType: result.matchType,
            references: result.references || [],
            topChunkPreview: result.topChunkPreview,
            methodsUsed: result.methodsUsed || [],
            parserType: parserType || 'both',
            question: question.trim()
        });

    } catch (error) {
        console.error('Matching error:', error);
        res.status(500).json({ message: 'Matching failed', error: error.message });
    }
});

/**
 * GET /api/match/diagnose?q=<query>&limit=<n>
 *
 * Diagnostic endpoint that returns the same query's results from each
 * retrieval method side-by-side (vector / BM25 / fused). Use this in dev
 * to A/B-compare quality after tuning indexes or weights.
 */
router.get('/diagnose', protect, async (req, res) => {
    const query = String(req.query.q || '').trim();
    const limit = Math.max(1, Math.min(parseInt(req.query.limit, 10) || 5, 25));
    if (!query) {
        return res.status(400).json({ message: 'q (query) is required' });
    }
    try {
        const result = await diagnose(query, { limit });
        // Strip the 3072-dim embeddings out of the response — we never want to
        // ship them to the client; they're only useful server-side.
        const stripEmbedding = (item) => {
            const doc = item?.doc || item;
            const { embedding, ...rest } = doc || {};
            return { ...item, doc: rest };
        };
        const stripList = (arr) => (arr || []).map(stripEmbedding);
        return res.status(200).json({
            query: result.query,
            vector: {
                chunks: stripList(result.vector.chunks),
                qaPairs: stripList(result.vector.qaPairs),
            },
            bm25: {
                chunks: stripList(result.bm25.chunks),
                qaPairs: stripList(result.bm25.qaPairs),
            },
            fused: {
                chunks: stripList(result.fused.chunks),
                qaPairs: stripList(result.fused.qaPairs),
            },
        });
    } catch (error) {
        console.error('Diagnose error:', error);
        res.status(500).json({ message: 'Diagnose failed', error: error.message });
    }
});

module.exports = router;
