const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/authMiddleware');
const { generateEmbedding } = require('../services/embeddingService');
const { findBestMatch } = require('../services/matchingService');
const { refineAnswer } = require('../services/llmService');
const Content = require('../models/Content');

/**
 * POST /api/match
 *
 * Find the best matching Q&A entry from the Content Library
 * for a given user question using cosine similarity.
 *
 * Protected: JWT required
 */
router.post('/', protect, async (req, res) => {
    const { question } = req.body;

    if (!question || typeof question !== 'string' || !question.trim()) {
        return res.status(400).json({ message: 'Question is required' });
    }

    try {
        // 1. Generate embedding for the query using the SAME model as content storage
        const queryEmbedding = await generateEmbedding(question.trim());

        // 2. Fetch all content — only the fields we need (lean for performance)
        const contentList = await Content.find({}, 'question answer category tags embedding').lean();

        if (contentList.length === 0) {
            return res.status(200).json({
                answer: null,
                confidence: 0,
                matchType: 'none',
                message: 'Content Library is empty. Add some Q&A entries first.',
                topMatches: [],
            });
        }

        // 3. Run similarity matching
        const { topMatches, best } = findBestMatch(queryEmbedding, contentList, 3);

        // 4. Refine the answer if it's a valid match (Strong/Medium)
        const rawAnswer = best.answer;
        const refinedAnswer = await refineAnswer(question.trim(), rawAnswer);

        const response = {
            answer: refinedAnswer, // Main answer is now refined
            rawAnswer: rawAnswer,  // Keep original for reference
            question: best.question,
            category: best.category,
            tags: best.tags,
            confidence: best.confidence,
            matchType: best.matchType,
            source: 'content_library',
            topMatches,
        };

        if (best.matchType === 'medium') {
            response.note = 'Partially relevant answer';
        }

        return res.status(200).json(response);

    } catch (error) {
        console.error('Matching error:', error);
        res.status(500).json({ message: 'Matching failed', error: error.message });
    }
});

module.exports = router;
