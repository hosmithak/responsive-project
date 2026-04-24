const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');

const execFileAsync = promisify(execFile);

/**
 * Extracts text from a PDF file using the system's pdftotext utility.
 * 
 * @param {string} pdfFilePath - Absolute path to the PDF file
 * @returns {Promise<string>} - Extracted text
 */
async function extractTextFromPDF(pdfFilePath) {
    try {
        // -layout: maintain original physical layout
        // -: output to stdout
        const { stdout } = await execFileAsync("pdftotext", ["-layout", pdfFilePath, "-"]);
        return stdout;
    } catch (err) {
        console.error(" pdftotext error:", err.message);
        return "";
    }
}

module.exports = { extractTextFromPDF };
