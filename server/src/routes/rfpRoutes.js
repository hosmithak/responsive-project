const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { protect } = require('../middleware/authMiddleware');
const { processQuestions } = require('../services/rfpService');
const { extractQuestionsLLM } = require('../services/extractionService');

// Multer config — memory storage (no disk writes needed for simple TXT/CSV)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max
    fileFilter: (_req, file, cb) => {
        const allowed = ['text/plain', 'text/csv', 'application/csv'];
        if (allowed.includes(file.mimetype) || file.originalname.match(/\.(txt|csv)$/i)) {
            cb(null, true);
        } else {
            cb(new Error('Only .txt and .csv files are supported in this route. Use /api/upload/questions for PDF/DOCX.'));
        }
    },
});

/**
 * POST /api/rfp/process
 * 
 * Handles immediate batch processing of a list of questions (pasted text).
 */
router.post('/process', protect, async (req, res) => {
    const { questions } = req.body;

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
        return res.status(400).json({ message: '`questions` must be a non-empty array of strings' });
    }

    // Safety cap for immediate processing
    const limit = 20;
    const itemsToProcess = questions.slice(0, limit);

    try {
        const results = await processQuestions(itemsToProcess);

        return res.status(200).json({
            summary: {
                total: results.length,
                strong: results.filter(r => r.matchType === 'strong').length,
                medium: results.filter(r => r.matchType === 'medium').length,
                none: results.filter(r => r.matchType === 'none' || r.matchType === 'error').length,
            },
            results,
            limitApplied: questions.length > limit ? limit : null
        });
    } catch (error) {
        console.error('Batch process error:', error);
        res.status(500).json({ message: 'Processing failed', error: error.message });
    }
});

/**
 * POST /api/rfp/upload
 * 
 * Handles file upload processing (legacy TXT/CSV flow).
 */
router.post('/upload', protect, upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded.' });
    }

    try {
        const raw = req.file.buffer.toString('utf-8');
        const questions = await extractQuestionsLLM(raw);

        if (questions.length === 0) {
            return res.status(400).json({ message: 'File contains no valid questions' });
        }

        const limit = 20;
        const results = await processQuestions(questions.slice(0, limit));

        return res.status(200).json({
            summary: {
                total: results.length,
                strong: results.filter((r) => r.matchType === 'strong').length,
                medium: results.filter((r) => r.matchType === 'medium').length,
                none: results.filter((r) => r.matchType === 'none' || r.matchType === 'error').length,
            },
            results,
            limitApplied: questions.length > limit ? limit : null
        });
    } catch (error) {
        console.error('RFP upload error:', error);
        res.status(500).json({ message: 'File processing failed', error: error.message });
    }
});

module.exports = router;
