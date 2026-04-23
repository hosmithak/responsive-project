const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

/**
 * Extracts page images from a PDF file using pdftoppm.
 * Note: Requires poppler-utils to be installed on the system.
 */
async function extractPageImagesFromPDF(pdfPath) {
    const tempDir = path.join(path.dirname(pdfPath), 'temp_images_' + Date.now());
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

    try {
        // Output images as PNGs: temp_images/page-1.png, page-2.png, etc.
        const command = `pdftoppm -png "${pdfPath}" "${path.join(tempDir, 'page')}"`;
        await execPromise(command);

        const files = fs.readdirSync(tempDir)
            .filter(f => f.endsWith('.png'))
            .sort((a, b) => {
                const numA = parseInt(a.match(/\d+/)[0]);
                const numB = parseInt(b.match(/\d+/)[0]);
                return numA - numB;
            });

        const imageBuffers = files.map(f => ({
            buffer: fs.readFileSync(path.join(tempDir, f)),
            pageNum: parseInt(f.match(/\d+/)[0])
        }));

        return imageBuffers;
    } catch (error) {
        console.error('PDF Image Extraction Error:', error);
        throw error;
    } finally {
        // Cleanup temp images
        if (fs.existsSync(tempDir)) {
            fs.readdirSync(tempDir).forEach(f => fs.unlinkSync(path.join(tempDir, f)));
            fs.rmdirSync(tempDir);
        }
    }
}

module.exports = { extractPageImagesFromPDF };
