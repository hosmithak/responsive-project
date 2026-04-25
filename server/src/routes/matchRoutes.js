const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getAnswer } = require('../services/answerService');

/**
 * POST /api/match
 *
 * Unified question-answering endpoint.
 * Uses getAnswer() which searches Q&A first, then Documents.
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
            parserType: parserType || 'both',
            question: question.trim()
        });

    } catch (error) {
        console.error('Matching error:', error);
        res.status(500).json({ message: 'Matching failed', error: error.message });
    }
});

module.exports = router;
