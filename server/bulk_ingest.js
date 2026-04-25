/**
 * bulk_ingest.js
 * -----------------------------------------------------------------------------
 * Headless bulk-ingestion script for the Content Library.
 *
 * Reuses the SAME pipeline that POST /api/library/upload uses (default
 * extractor + Docling) so the chunks it produces are byte-for-byte identical
 * to what you'd get by uploading via the UI.
 *
 * Designed to be run on an EC2 box where you have copied a folder of
 * documents. It connects to the same MongoDB Atlas cluster as the local
 * server, so as soon as a file finishes the chunks appear in your local
 * Content Library.
 *
 * Usage:
 *   node bulk_ingest.js <folder> [options]
 *
 * Options:
 *   --category=<name>          Default: "General"
 *   --tags=tag1,tag2           Default: none
 *   --concurrency=<N>          Default: 2 (be polite to OpenAI rate limits)
 *   --user=<ObjectId>          uploadedBy. Default: a synthetic dummy id.
 *   --skip-docling             Skip Docling pipeline (faster, fewer chunks)
 *   --dry-run                  List files only, do nothing
 *   --resume                   Skip files whose filename already exists in
 *                              the Document collection (default: true)
 *   --no-resume                Force re-ingest even if already present
 *   --log=<path>               Log file. Default: ./bulk_ingest.log
 *
 * Examples:
 *   node bulk_ingest.js ~/docs-to-ingest
 *   node bulk_ingest.js ~/docs --category=Security --concurrency=3
 *   node bulk_ingest.js ~/docs --skip-docling --tags=rfp,2024
 */

const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const mammoth = require('mammoth');
const xlsx = require('xlsx');

// Load .env from server/.env (this script lives in server/)
dotenv.config({ path: path.join(__dirname, '.env') });

const { generateEmbedding } = require('./src/services/embeddingService');
const {
    extractStructuredFromImage,
    extractTablesFromText,
    extractFactsFromImage,
} = require('./src/services/groqVisionService');
const { extractTextFromPDF } = require('./src/services/pdfTextExtractor');
const { extractPageImagesFromPDF } = require('./src/services/pdfImageExtractor');
const { parseWithDocling } = require('./src/services/doclingService');
const Document = require('./src/models/Document');
const DocumentChunk = require('./src/models/DocumentChunk');

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
    process.exit(0);
}

const folder = path.resolve(argv[0]);
const flags = argv.slice(1).reduce((acc, raw) => {
    const [k, v] = raw.replace(/^--/, '').split('=');
    acc[k] = v === undefined ? true : v;
    return acc;
}, {});

const CATEGORY = flags.category || 'General';
const TAGS = flags.tags ? flags.tags.split(',').map((t) => t.trim()).filter(Boolean) : [];
const CONCURRENCY = Math.max(1, parseInt(flags.concurrency, 10) || 2);
// MongoDB ObjectIds are 24 hex chars. The dummy id below is a valid placeholder
// representing the bulk-ingest tool itself.
const USER_ID = flags.user || '000000000000000000000001';
const SKIP_DOCLING = !!flags['skip-docling'];
const DRY_RUN = !!flags['dry-run'];
const RESUME = flags['no-resume'] ? false : true;
const LOG_PATH = path.resolve(flags.log || './bulk_ingest.log');

const SUPPORTED_EXTS = new Set([
    '.pdf', '.docx', '.txt', '.csv', '.xlsx', '.xls',
    '.png', '.jpg', '.jpeg',
]);

// ---------------------------------------------------------------------------
// Preflight: verify required system binaries are installed.
// PDFs go through `pdftotext` and `pdftoppm` from poppler-utils. Without
// those, every PDF silently produces 0 chunks. Refuse to start so the user
// knows immediately.
// ---------------------------------------------------------------------------
function checkBinary(name) {
    try {
        execSync(`command -v ${name}`, { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}
function preflight() {
    const missing = [];
    if (!checkBinary('pdftotext')) missing.push('pdftotext');
    if (!checkBinary('pdftoppm')) missing.push('pdftoppm');
    if (missing.length > 0) {
        console.error('');
        console.error('────────────────────────────────────────────────────────────');
        console.error(`ERROR: missing required binaries: ${missing.join(', ')}`);
        console.error('These come from the `poppler-utils` package and are needed');
        console.error('to extract text/images from PDFs.');
        console.error('');
        console.error('Install them on Ubuntu/Debian with:');
        console.error('    sudo apt-get update && sudo apt-get install -y poppler-utils');
        console.error('────────────────────────────────────────────────────────────');
        console.error('');
        process.exit(1);
    }
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------
const logStream = DRY_RUN ? null : fs.createWriteStream(LOG_PATH, { flags: 'a' });
function log(line) {
    const stamped = `[${new Date().toISOString()}] ${line}`;
    console.log(stamped);
    if (logStream) logStream.write(stamped + '\n');
}

// ---------------------------------------------------------------------------
// Helpers (copied verbatim from libraryRoutes.js so behaviour is identical)
// ---------------------------------------------------------------------------
function splitByHeadings(text) {
    const lines = text.split('\n');
    const sections = [];
    let currentSection = { title: 'General', content: '' };
    const headingRegex = /^(\d+\.\s*)?([A-Z][A-Z\s\d\(\)]{2,}|[A-Z][a-z]+\s?[A-Z][a-zA-Z\s\d\(\)]{1,})$/;
    for (let line of lines) {
        line = line.trim();
        if (!line) continue;
        if (headingRegex.test(line)) {
            if (currentSection.content.trim().length > 0) sections.push({ ...currentSection });
            currentSection = { title: line, content: '' };
        } else {
            currentSection.content += line + '\n';
        }
    }
    if (currentSection.content.trim().length > 0) sections.push(currentSection);
    return sections;
}

async function storeChunksWithSections(blocks, filename, documentId, parserType, tags, category) {
    const chunkSize = 2000;
    const overlap = 400;
    const chunks = [];
    for (const block of blocks) {
        const cleanedBlock = block.split('\n').map((l) => l.trim().replace(/\s{3,}/g, '   ')).join('\n');
        const sections = splitByHeadings(cleanedBlock);
        for (const section of sections) {
            const text = section.content;
            if (!text || text.trim().length < 10) continue;
            for (let i = 0; i < text.length; i += chunkSize - overlap) {
                const chunkContent = text.slice(i, i + chunkSize);
                if (chunkContent.length < 50 && i > 0) continue;
                const embedding = await generateEmbedding(chunkContent);
                if (!embedding || embedding.length === 0) continue;
                chunks.push({
                    documentId, filename, type: 'text', content: chunkContent,
                    embedding, section: section.title, parserType,
                    metadata: { tags, category },
                });
            }
        }
    }
    return chunks;
}

function inferTableName(filename, sheetName) {
    if (sheetName && sheetName.toLowerCase() !== 'sheet1') {
        return sheetName.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    }
    const base = filename.replace(/^\d+-/, '').replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    return base || 'Table';
}

function buildEmbeddingText(headers, dataRows, tableName) {
    const facts = [];
    facts.push(`Table "${tableName || 'data'}" columns: ${headers.join(', ')}.`);
    for (const row of dataRows) {
        const cells = row.split('|').map((c) => c.trim());
        const pairs = headers.map((h, i) => {
            const v = cells[i];
            return v && v.length > 0 ? `${h}: ${v}` : null;
        }).filter(Boolean);
        if (pairs.length > 0) facts.push(`In ${tableName || 'this table'}, ${pairs.join(', ')}.`);
    }
    return facts.join('\n');
}

function buildStructuredContent(tableName, headers, dataRows) {
    return [`Table: ${tableName}`, '', 'Columns:', headers.join(' | '), '', 'Records:', ...dataRows].join('\n');
}

async function storeTableChunks(blocks, filename, documentId, sheetName, parserType, tags, category) {
    const ROWS_PER_CHUNK = 5;
    const chunks = [];
    for (const block of blocks) {
        if (!block || block.trim().length < 10) continue;
        const rows = block.split('\n').filter((r) => r.trim().length > 0);
        if (rows.length < 2) continue;
        const headers = rows[0].split('|').map((c) => c.trim()).filter(Boolean);
        if (headers.length === 0) continue;
        const dataRows = rows.slice(1).filter((r) => r.trim().length > 0);
        if (dataRows.length === 0) continue;
        const tableName = inferTableName(filename, sheetName);
        for (let i = 0; i < dataRows.length; i += ROWS_PER_CHUNK) {
            const chunkRows = dataRows.slice(i, i + ROWS_PER_CHUNK);
            const structuredContent = buildStructuredContent(tableName, headers, chunkRows);
            const embText = buildEmbeddingText(headers, chunkRows, tableName);
            const embedding = await generateEmbedding(embText);
            if (!embedding || embedding.length === 0) continue;
            chunks.push({
                documentId, filename, type: 'table', content: structuredContent,
                embedding, section: tableName, parserType,
                tableMetadata: {
                    tableName, headers, totalRows: dataRows.length,
                    chunkRowStart: i + 1, chunkRowEnd: i + chunkRows.length,
                },
                metadata: { tags, category },
            });
        }
    }
    return chunks;
}

async function storeOtherChunks(blocks, filename, documentId, type, parserType, tags, category) {
    const chunks = [];
    for (const content of blocks) {
        if (!content || content.trim().length < 10) continue;
        const embedding = await generateEmbedding(content);
        if (!embedding || embedding.length === 0) continue;
        chunks.push({
            documentId, filename, type, content,
            embedding, section: type.toUpperCase(), parserType,
            metadata: { tags, category },
        });
    }
    return chunks;
}

function parseHtmlTables(html) {
    const stripTags = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    const tables = [];
    const tableParts = html.split(/<table[^>]*>/i);
    for (let t = 1; t < tableParts.length; t++) {
        const tableContent = tableParts[t].split(/<\/table>/i)[0];
        const rows = [];
        const rowParts = tableContent.split(/<tr[^>]*>/i);
        for (let r = 1; r < rowParts.length; r++) {
            const rowContent = rowParts[r].split(/<\/tr>/i)[0];
            const cells = [];
            const cellParts = rowContent.split(/<t[dh][^>]*>/i);
            for (let c = 1; c < cellParts.length; c++) {
                const cellContent = cellParts[c].split(/<\/t[dh]>/i)[0];
                cells.push(stripTags(cellContent));
            }
            if (cells.length > 0 && cells.some((c) => c.trim().length > 0)) {
                rows.push(cells.join(' | '));
            }
        }
        if (rows.length > 0) tables.push(rows.join('\n'));
    }
    return tables;
}

function getMimeFromExt(ext) {
    const map = {
        '.pdf': 'application/pdf',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.txt': 'text/plain',
        '.csv': 'text/csv',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.xls': 'application/vnd.ms-excel',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
    };
    return map[ext.toLowerCase()] || 'application/octet-stream';
}

// ---------------------------------------------------------------------------
// Per-file pipeline (mirrors POST /api/library/upload)
// ---------------------------------------------------------------------------
async function processFile(filepath) {
    const filename = path.basename(filepath);
    const ext = path.extname(filename).toLowerCase();
    const mimetype = getMimeFromExt(ext);
    const fileBuffer = fs.readFileSync(filepath);

    // Resume support: skip if a Document with this filename already has chunks.
    if (RESUME) {
        const existing = await Document.findOne({ filename });
        if (existing) {
            const existingChunks = await DocumentChunk.countDocuments({ documentId: existing._id });
            if (existingChunks > 0) {
                log(`SKIP  ${filename} (already ingested, ${existingChunks} chunks)`);
                return { skipped: true };
            }
        }
    }

    // 1. Document record
    const doc = await Document.create({
        filename,
        filepath: path.resolve(filepath),
        fileType: ['png', 'jpg', 'jpeg'].includes(ext.replace('.', '')) ? 'image' : ext.replace('.', ''),
        category: CATEGORY,
        tags: TAGS,
        uploadedBy: USER_ID,
        uploadedAt: new Date(),
    });

    // 2. Run both pipelines in parallel
    const promises = [
        // Default
        (async () => {
            try {
                let extractedTextBlocks = [];
                let extractedTables = [];
                let extractedImages = [];

                if (mimetype === 'text/plain') {
                    extractedTextBlocks.push(fileBuffer.toString('utf-8'));
                } else if (mimetype.includes('wordprocessingml.document')) {
                    const [rawResult, htmlResult] = await Promise.all([
                        mammoth.extractRawText({ buffer: fileBuffer }),
                        mammoth.convertToHtml({ buffer: fileBuffer }),
                    ]);
                    if (rawResult.value) extractedTextBlocks.push(rawResult.value);
                    extractedTables.push(...parseHtmlTables(htmlResult.value || ''));
                } else if (mimetype === 'text/csv') {
                    extractedTables.push(fileBuffer.toString('utf-8'));
                } else if (mimetype.includes('spreadsheetml.sheet') || mimetype === 'application/vnd.ms-excel') {
                    const workbook = xlsx.read(fileBuffer, { type: 'buffer' });
                    for (const sheetName of workbook.SheetNames) {
                        const sheet = workbook.Sheets[sheetName];
                        const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
                        const tableText = rows
                            .filter((r) => r.some((c) => c !== null && c !== undefined && c !== ''))
                            .map((row) => row.join(' | '))
                            .join('\n');
                        if (tableText.trim().length > 10) {
                            const tableChunks = await storeTableChunks(
                                [tableText], filename, doc._id, sheetName, 'default', TAGS, CATEGORY,
                            );
                            if (tableChunks.length > 0) await DocumentChunk.insertMany(tableChunks);
                        }
                    }
                } else if (mimetype === 'application/pdf') {
                    const pdfText = await extractTextFromPDF(filepath);
                    if (pdfText && pdfText.trim().length > 50) {
                        extractedTextBlocks.push(pdfText);
                        try {
                            const groqResult = await extractTablesFromText(pdfText);
                            extractedTables.push(...(groqResult?.tables || []));
                        } catch (e) {
                            console.warn(`   table extraction failed: ${e.message}`);
                        }
                    }
                    try {
                        const imageBuffers = await extractPageImagesFromPDF(filepath);
                        for (let imgIdx = 0; imgIdx < imageBuffers.length; imgIdx++) {
                            const { buffer, pageNum } = imageBuffers[imgIdx];
                            if (imgIdx > 0) await new Promise((r) => setTimeout(r, 1000));
                            const [pageFacts, visionResult] = await Promise.all([
                                extractFactsFromImage(buffer, 'image/png'),
                                extractStructuredFromImage(buffer, 'image/png'),
                            ]);
                            if (pageFacts.length > 0) pageFacts.forEach((f) => extractedTextBlocks.push(`[PDF page ${pageNum}]: ${f}`));
                            const rawTexts = (visionResult.textBlocks || []).filter((t) => t?.trim().length > 5);
                            if (rawTexts.length > 0) extractedTextBlocks.push(`[PDF page ${pageNum}]: ${rawTexts.join(' | ')}`);
                            const tables = (visionResult.tables || []).filter((t) => t?.trim().length > 10);
                            if (tables.length > 0) extractedTables.push(...tables);
                            const descriptions = (visionResult.imageDescriptions || []).map((d) => `[Image page ${pageNum}]: ${d}`);
                            if (descriptions.length > 0) extractedImages.push(...descriptions);
                        }
                    } catch (imgErr) {
                        console.warn(`   PDF image extraction failed: ${imgErr.message}`);
                    }
                } else if (mimetype.startsWith('image/')) {
                    const [imageFacts, visionResult] = await Promise.all([
                        extractFactsFromImage(fileBuffer, mimetype),
                        extractStructuredFromImage(fileBuffer, mimetype),
                    ]);
                    if (imageFacts.length > 0) extractedTextBlocks.push(...imageFacts);
                    const imageTables = (visionResult.tables || []).filter((t) => t?.trim().length > 10);
                    if (imageTables.length > 0) extractedTables.push(...imageTables);
                    extractedTextBlocks.push(...(visionResult.textBlocks || []));
                    extractedImages.push(...(visionResult.imageDescriptions || []));
                }

                // If we extracted nothing at all, treat that as a failure so
                // the FAIL line in the log is honest about what happened.
                const totalRaw =
                    extractedTextBlocks.length + extractedTables.length + extractedImages.length;
                if (totalRaw === 0) {
                    return {
                        parser: 'default',
                        status: 'failed',
                        chunks: 0,
                        error: `extractor produced 0 blocks for .${ext.replace('.', '')} (is poppler-utils installed? does the file have selectable text?)`,
                    };
                }

                const textChunks = await storeChunksWithSections(extractedTextBlocks, filename, doc._id, 'default', TAGS, CATEGORY);
                const tableChunks = await storeTableChunks(extractedTables, filename, doc._id, '', 'default', TAGS, CATEGORY);
                const imageChunks = await storeOtherChunks(extractedImages, filename, doc._id, 'image', 'default', TAGS, CATEGORY);
                const allChunks = [...textChunks, ...tableChunks, ...imageChunks];
                if (allChunks.length > 0) await DocumentChunk.insertMany(allChunks);
                return {
                    parser: 'default',
                    chunks: allChunks.length,
                    status: allChunks.length > 0 ? 'success' : 'failed',
                };
            } catch (err) {
                return { parser: 'default', status: 'failed', error: err.message };
            }
        })(),

        // Docling
        SKIP_DOCLING
            ? Promise.resolve({ parser: 'docling', status: 'skipped', chunks: 0 })
            : (async () => {
                try {
                    const doclingResult = await parseWithDocling(path.resolve(filepath), filename);
                    if (!doclingResult) throw new Error('Docling service returned null');
                    const doclingChunks = [];
                    for (const section of (doclingResult.sections || [])) {
                        if (!section.content || section.content.trim().length < 10) continue;
                        const embedding = await generateEmbedding(section.content);
                        if (embedding && embedding.length > 0) {
                            doclingChunks.push({
                                documentId: doc._id, filename, type: 'text', content: section.content,
                                embedding, section: section.title || 'General', parserType: 'docling',
                                metadata: { tags: TAGS, category: CATEGORY },
                            });
                        }
                    }
                    for (const table of (doclingResult.tables || [])) {
                        if (!table.content || table.content.trim().length < 10) continue;
                        const embedding = await generateEmbedding(table.content);
                        if (embedding && embedding.length > 0) {
                            doclingChunks.push({
                                documentId: doc._id, filename, type: 'table', content: table.content,
                                embedding, section: table.title || 'TABLE', parserType: 'docling',
                                metadata: { tags: TAGS, category: CATEGORY },
                            });
                        }
                    }
                    for (const block of (doclingResult.text_blocks || [])) {
                        if (!block.content || block.content.trim().length < 10) continue;
                        const embedding = await generateEmbedding(block.content);
                        if (embedding && embedding.length > 0) {
                            doclingChunks.push({
                                documentId: doc._id, filename, type: 'text', content: block.content,
                                embedding, section: 'General', parserType: 'docling',
                                metadata: { tags: TAGS, category: CATEGORY },
                            });
                        }
                    }
                    if (doclingChunks.length > 0) await DocumentChunk.insertMany(doclingChunks);
                    return { parser: 'docling', status: 'success', chunks: doclingChunks.length };
                } catch (err) {
                    return { parser: 'docling', status: 'failed', error: err.message };
                }
            })(),
    ];

    const [defaultRes, doclingRes] = await Promise.all(promises);

    const totalChunks = (defaultRes.chunks || 0) + (doclingRes.chunks || 0);
    if (totalChunks === 0) {
        // No chunks were produced — clean up the empty Document record so a
        // future --resume run will retry it.
        await Document.deleteOne({ _id: doc._id });
        log(`FAIL  ${filename} default=${defaultRes.status} docling=${doclingRes.status} (no chunks)`);
        return { failed: true };
    }

    log(`OK    ${filename} default=${defaultRes.chunks || 0} docling=${doclingRes.chunks || 0}`);
    return { ok: true, defaultChunks: defaultRes.chunks || 0, doclingChunks: doclingRes.chunks || 0 };
}

// ---------------------------------------------------------------------------
// Walk + worker pool
// ---------------------------------------------------------------------------
function walkDir(dir) {
    const found = [];
    const stack = [dir];
    while (stack.length) {
        const cur = stack.pop();
        let entries;
        try { entries = fs.readdirSync(cur, { withFileTypes: true }); }
        catch { continue; }
        for (const e of entries) {
            const full = path.join(cur, e.name);
            if (e.isDirectory()) stack.push(full);
            else if (e.isFile()) {
                const ext = path.extname(e.name).toLowerCase();
                if (SUPPORTED_EXTS.has(ext)) found.push(full);
            }
        }
    }
    return found.sort();
}

async function runPool(items, worker, concurrency) {
    let i = 0;
    const total = items.length;
    const stats = { ok: 0, skip: 0, fail: 0 };
    const runners = Array.from({ length: concurrency }, async () => {
        while (true) {
            const idx = i++;
            if (idx >= total) return;
            const item = items[idx];
            try {
                const res = await worker(item, idx, total);
                if (res?.ok) stats.ok++;
                else if (res?.skipped) stats.skip++;
                else stats.fail++;
            } catch (err) {
                stats.fail++;
                log(`FAIL  ${path.basename(item)} ${err.message}`);
            }
        }
    });
    await Promise.all(runners);
    return stats;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
(async () => {
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
        console.error(`Folder not found: ${folder}`);
        process.exit(1);
    }

    // Refuse to start if pdftotext / pdftoppm are missing — otherwise every
    // PDF would silently produce 0 chunks.
    preflight();

    log(`──────────── Bulk ingest started ────────────`);
    log(`folder=${folder}`);
    log(`category=${CATEGORY}  tags=${JSON.stringify(TAGS)}  concurrency=${CONCURRENCY}  skipDocling=${SKIP_DOCLING}  resume=${RESUME}  dryRun=${DRY_RUN}`);

    const files = walkDir(folder);
    log(`Found ${files.length} supported files (${[...SUPPORTED_EXTS].join(', ')})`);

    if (DRY_RUN) {
        files.forEach((f) => console.log(f));
        process.exit(0);
    }
    if (files.length === 0) {
        log('Nothing to do.');
        process.exit(0);
    }

    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI is not set. Make sure server/.env exists and is loaded.');
        process.exit(1);
    }
    if (!process.env.OPENAI_API_KEY) {
        console.error('OPENAI_API_KEY is not set. Embeddings will fail.');
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI);
    log('MongoDB connected.');

    const t0 = Date.now();
    const stats = await runPool(files, async (filepath, idx, total) => {
        log(`(${idx + 1}/${total}) ${path.basename(filepath)}`);
        return processFile(filepath);
    }, CONCURRENCY);

    const dur = ((Date.now() - t0) / 1000).toFixed(1);
    log(`──────────── Done in ${dur}s ────────────`);
    log(`ok=${stats.ok}  skipped=${stats.skip}  failed=${stats.fail}  total=${files.length}`);

    await mongoose.disconnect();
    if (logStream) logStream.end();
    process.exit(stats.fail > 0 ? 2 : 0);
})().catch((err) => {
    console.error('Fatal:', err);
    process.exit(1);
});
