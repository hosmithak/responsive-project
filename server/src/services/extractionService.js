const fs = require('fs-extra');
const pdf = require('pdf-parse');
const mammoth = require('mammoth');
const path = require('path');
const llmService = require('./llmService');

/**
 * Parses different document types and returns raw text.
 * 
 * @param {string} filePath - Absolute path to the uploaded file
 * @param {string} mimeType - File mime type
 * @returns {Promise<string>} - Extracted text
 */
async function parseDocument(filePath, mimeType) {
    const ext = path.extname(filePath).toLowerCase();

    if (ext === '.pdf' || mimeType === 'application/pdf') {
        const dataBuffer = await fs.readFile(filePath);
        const data = await pdf(dataBuffer);
        return data.text;
    }

    if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const result = await mammoth.extractRawText({ path: filePath });
        return result.value;
    }

    if (ext === '.txt' || mimeType === 'text/plain' || ext === '.csv') {
        return await fs.readFile(filePath, 'utf-8');
    }

    throw new Error(`Unsupported file type: ${ext}`);
}

/**
 * Extracts question-like lines from a block of text based on keywords and punctuation.
 * 
 * @param {string} text - Raw text from document
 * @returns {string[]} - Extracted questions
 */
function extractQuestions(text) {
    if (!text) return [];

    const lines = text.split(/\r?\n/);
    const questions = [];

    // Keywords that strictly indicate a prompt or requirement
    const keywords = [
        'what', 'how', 'do', 'does', 'is', 'are', 'can',
        'describe', 'explain', 'provide', 'list'
    ];

    lines.forEach(line => {
        let trimmed = line.trim();
        // Ignore noise: empty, too short, or just numbers/bullets
        if (!trimmed || trimmed.length < 15 || /^[\d\.\s\-\*•]+$/.test(trimmed)) return;

        // Clean up leading numbering and bullets (e.g., "1.1 What...", "a) Describe...", "- Provide...")
        let cleaned = trimmed.replace(/^([\d\.]{1,8}|[a-z]\)|[ivx]+\.|[\-\*•])\s+/i, '').trim();

        const lower = cleaned.toLowerCase();

        // Heuristic 1: Ends with a question mark
        const isQuestionMark = cleaned.endsWith('?');

        // Heuristic 2: Starts with a question keyword (checked after cleaning)
        const firstWord = lower.split(/\s+/)[0].replace(/[^a-z]/g, '');
        const isKeyword = keywords.includes(firstWord);

        if (isQuestionMark || isKeyword) {
            // Further validation: Ensure there are enough words to be a real question
            if (cleaned.split(/\s+/).length >= 3 && !questions.includes(cleaned)) {
                questions.push(cleaned);
            }
        }
    });

    return questions;
}

/**
 * Extracts questions using the LLM for higher accuracy.
 * 
 * @param {string} text - Raw text from document
 * @returns {Promise<string[]>} - Extracted questions
 */
async function extractQuestionsLLM(text) {
    // Falls back to heuristic if LLM fails or is not available
    try {
        const questions = await llmService.extractQuestions(text);
        if (questions && questions.length > 0) {
            return questions;
        }
    } catch (err) {
        console.error('LLM Extraction failed, falling back to heuristic:', err.message);
    }

    return extractQuestions(text);
}

module.exports = {
    parseDocument,
    extractQuestions,
    extractQuestionsLLM
};
