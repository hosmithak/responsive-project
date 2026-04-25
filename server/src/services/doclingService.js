/**
 * Docling Service Client
 *
 * Sends documents to the Docling Python microservice for structured parsing.
 * Returns null on failure for graceful fallback.
 */

const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

const DOCLING_URL = process.env.DOCLING_SERVICE_URL || 'http://localhost:5001';

/**
 * Parse a document using the Docling microservice.
 *
 * @param {string} filePath - Absolute path to the file on disk
 * @param {string} filename - Original filename
 * @returns {Promise<Object|null>} Structured result or null if service unavailable
 *
 * Returns: { sections: [], tables: [], text_blocks: [], metadata: {} }
 */
async function parseWithDocling(filePath, filename) {
    try {
        console.log(`[Docling Client] Sending ${filename} to ${DOCLING_URL}/parse`);

        const form = new FormData();
        form.append('file', fs.createReadStream(filePath), {
            filename: filename,
            contentType: 'application/octet-stream'
        });

        const fetch = require('node-fetch');

        const response = await fetch(`${DOCLING_URL}/parse`, {
            method: 'POST',
            body: form,
            headers: form.getHeaders(),
            timeout: 120000 // 2 minute timeout for large documents
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`[Docling Client] Server returned ${response.status}: ${errorText}`);
            return null;
        }

        const result = await response.json();

        console.log(`[Docling Client] Success: ${result.sections?.length || 0} sections, ` +
            `${result.tables?.length || 0} tables, ${result.text_blocks?.length || 0} text_blocks`);

        return result;

    } catch (error) {
        console.error(`[Docling Client] Failed to reach Docling service: ${error.message}`);
        return null;
    }
}

/**
 * Check if the Docling service is reachable.
 * @returns {Promise<boolean>}
 */
async function isDoclingAvailable() {
    try {
        const fetch = require('node-fetch');
        const response = await fetch(`${DOCLING_URL}/health`, { timeout: 5000 });
        return response.ok;
    } catch {
        return false;
    }
}

module.exports = { parseWithDocling, isDoclingAvailable };
