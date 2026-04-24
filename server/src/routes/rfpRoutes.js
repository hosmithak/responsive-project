const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mammoth = require('mammoth');
const xlsx = require('xlsx');
const { protect } = require('../middleware/authMiddleware');
const { extractTextFromPDF } = require('../services/pdfTextExtractor');
const { extractQuestionsFromText, cleanQuestion } = require('../services/rfpService');

// Configure Multer for RFP uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadPath = path.join(__dirname, '../../uploads/rfp');
        if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath, { recursive: true });
        cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
        cb(null, `${Date.now()}-${file.originalname}`);
    }
});

const upload = multer({ storage });

/**
 * @route   POST /api/rfp/upload
 * @desc    Upload an RFP document and extract questions
 */
router.post('/upload', protect, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const filePath = req.file.path;
        const ext = path.extname(req.file.originalname).toLowerCase();
        let text = '';

        if (ext === '.pdf') {
            text = await extractTextFromPDF(filePath);
        } else if (ext === '.txt' || ext === '.csv') {
            text = fs.readFileSync(filePath, 'utf8');
        } else if (ext === '.docx') {
            const result = await mammoth.extractRawText({ path: filePath });
            text = result.value;
        } else if (ext === '.xlsx') {
            const workbook = xlsx.readFile(filePath);
            const sheetName = workbook.SheetNames[0];
            const sheet = workbook.Sheets[sheetName];
            text = xlsx.utils.sheet_to_txt(sheet);
        } else {
            return res.status(400).json({ message: 'Unsupported file type' });
        }

        const questions = await extractQuestionsFromText(text);
        
        res.json({ questions });
    } catch (error) {
        console.error('RFP Upload/Extraction Error:', error);
        res.status(500).json({ message: 'Internal server error during extraction' });
    }
});

/**
 * @route   POST /api/rfp/process-pasted
 * @desc    Process a list of pasted questions
 */
router.post('/process-pasted', protect, async (req, res) => {
    try {
        const { text } = req.body;
        if (!text) return res.status(400).json({ message: 'No text provided' });

        // Split by lines, clean each, and filter
        const rawLines = text.split('\n');
        const cleaned = rawLines
            .map(cleanQuestion)
            .filter(q => q.length > 5);

        // Deduplicate
        const questions = [...new Set(cleaned)];
        
        res.json({ questions });
    } catch (error) {
        res.status(500).json({ message: 'Processing failed' });
    }
});

module.exports = router;
