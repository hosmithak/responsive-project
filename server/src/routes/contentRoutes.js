const express = require('express');
const router = express.Router();
const Content = require('../models/Content');
const { generateEmbedding } = require('../services/embeddingService');
const { protect, adminOnly } = require('../middleware/authMiddleware');

// All content routes are protected
router.use(protect);

// ── POST /api/content ───────────────────────────────────────────────────────
// Add new Q&A content (any authenticated user)
router.post('/', async (req, res) => {
    const { question, answer, category, tags } = req.body;

    if (!question || !answer) {
        return res.status(400).json({ message: 'Question and answer are required' });
    }

    try {
        // Combine question + answer for a richer embedding
        const textToEmbed = `${question} ${answer}`;
        const embedding = await generateEmbedding(textToEmbed);

        const content = await Content.create({
            question,
            answer,
            embedding,
            category: category || 'General',
            tags: Array.isArray(tags) ? tags : (tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : []),
            createdBy: req.user.id,
        });

        res.status(201).json({ message: 'Content added successfully', content });
    } catch (error) {
        res.status(500).json({ message: 'Failed to add content', error: error.message });
    }
});

// ── GET /api/content ────────────────────────────────────────────────────────
// List all content — optional filters: ?category=X&tags=X
router.get('/', async (req, res) => {
    const { category, tags } = req.query;

    const filter = {};
    if (category) filter.category = { $regex: new RegExp(category, 'i') };
    if (tags) {
        const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);
        if (tagList.length) filter.tags = { $in: tagList };
    }

    try {
        const contents = await Content.find(filter)
            .populate('createdBy', 'email role')
            .sort({ createdAt: -1 });

        res.status(200).json({ count: contents.length, contents });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch content', error: error.message });
    }
});

// ── DELETE /api/content/:id ─────────────────────────────────────────────────
// Delete a content entry — ADMIN only
router.delete('/:id', adminOnly, async (req, res) => {
    try {
        const content = await Content.findById(req.params.id);
        if (!content) {
            return res.status(404).json({ message: 'Content not found' });
        }

        await content.deleteOne();
        res.status(200).json({ message: 'Content deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete content', error: error.message });
    }
});

module.exports = router;
