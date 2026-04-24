const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const os = require('os');

const execFileAsync = promisify(execFile);

/**
 * Renders each PDF page as a PNG using pdftoppm (from poppler-utils).
 * 
 * @param {string} pdfFilePath - Absolute path to the PDF file
 * @returns {Promise<Array<{buffer: Buffer, pageNum: number}>>}
 */
async function extractPageImagesFromPDF(pdfFilePath) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_pages_"));
    const outputPrefix = path.join(tmpDir, "page");
    const imageBuffers = [];

    try {
        // -r 150: 150 DPI is usually enough for OCR
        await execFileAsync("pdftoppm", [
            "-png",
            "-r", "150",
            pdfFilePath,
            outputPrefix,
        ]);

        const files = fs
            .readdirSync(tmpDir)
            .filter((f) => f.endsWith(".png"))
            .sort();

        for (let i = 0; i < files.length; i++) {
            const filePath = path.join(tmpDir, files[i]);
            const buffer = fs.readFileSync(filePath);
            if (buffer.length > 1000) {
                imageBuffers.push({ buffer, pageNum: i + 1 });
            }
        }
    } catch (err) {
        console.error(" pdftoppm error:", err.message);
    } finally {
        try {
            fs.readdirSync(tmpDir).forEach((f) =>
                fs.unlinkSync(path.join(tmpDir, f))
            );
            fs.rmdirSync(tmpDir);
        } catch (_) { }
    }

    return imageBuffers;
}

module.exports = { extractPageImagesFromPDF };
