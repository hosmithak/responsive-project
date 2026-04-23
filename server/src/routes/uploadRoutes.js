const express = require('express');
const multer = require('multer');
const mammoth = require('mammoth');
const xlsx = require('xlsx');
const pdf = require('pdf-parse');
const fs = require('fs');
const path = require('path');
const DocumentChunk = require('../models/DocumentChunk');
const Document = require('../models/Document');
const { generateEmbedding } = require('../services/embeddingService');
const {
    extractStructuredFromImage,
    extractTablesFromText,
    extractFactsFromImage
} = require('../services/groqVisionService');
const { extractPageImagesFromPDF } = require('../services/pdfImageExtractor');

const router = express.Router();

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname),
});

const upload = multer({ storage });

function splitByHeadings(text) {
    const lines = text.split("\n");
    const sections = [];
    let currentSection = { title: "General", content: "" };
    const headingRegex = /^([A-Z][A-Z\s\d\(\)]{2,}|[A-Z][a-z]+\s?[A-Z][a-zA-Z\s\d\(\)]{1,})$/;
    for (let line of lines) {
        line = line.trim();
        if (!line) continue;
        if (headingRegex.test(line)) {
            if (currentSection.content.trim().length > 0) sections.push({ ...currentSection });
            currentSection = { title: line, content: "" };
        } else {
            currentSection.content += line + "\n";
        }
    }
    if (currentSection.content.trim().length > 0) sections.push(currentSection);
    return sections;
}

async function storeChunksWithSections(blocks, filename) {
    const chunkSize = 800;
    const overlap = 150;
    for (const block of blocks) {
        const sections = splitByHeadings(block);
        for (const section of sections) {
            const text = section.content;
            if (!text || text.trim().length < 20) continue;
            for (let i = 0; i < text.length; i += chunkSize - overlap) {
                const chunk = text.slice(i, i + chunkSize);
                const embedding = await generateEmbedding(chunk);
                if (!embedding || embedding.length === 0) continue;
                await DocumentChunk.create({ filename, type: "text", content: chunk, embedding, section: section.title });
            }
        }
    }
}

function inferTableName(filename, sheetName) {
    if (sheetName && sheetName.toLowerCase() !== "sheet1") {
        return sheetName.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    }
    const base = filename
        .replace(/^\d+-/, "")
        .replace(/\.[^.]+$/, "")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
    return base || "Table";
}

function buildEmbeddingText(headers, dataRows, tableName) {
    const facts = [];
    facts.push(`Table "${tableName || "data"}" columns: ${headers.join(", ")}.`);
    for (const row of dataRows) {
        const cells = row.split("|").map((c) => c.trim());
        const pairs = headers
            .map((h, i) => {
                const v = cells[i];
                return v && v.length > 0 ? `${h}: ${v}` : null;
            })
            .filter(Boolean);

        if (pairs.length > 0) {
            facts.push(`In ${tableName || "this table"}, ${pairs.join(", ")}.`);
        }
    }
    return facts.join("\n");
}

function buildStructuredContent(tableName, headers, dataRows) {
    return [
        `Table: ${tableName}`,
        "",
        "Columns:",
        headers.join(" | "),
        "",
        "Records:",
        ...dataRows,
    ].join("\n");
}

async function storeTableChunks(blocks, filename, sheetName = "") {
    const ROWS_PER_CHUNK = 5;
    const sectionName = "TABLE";

    for (const block of blocks) {
        if (!block || block.trim().length < 10) continue;

        const rows = block.split("\n").filter((r) => r.trim().length > 0);
        if (rows.length < 2) continue;

        const headerRow = rows[0];
        const headers = headerRow.split("|").map((c) => c.trim()).filter(Boolean);
        if (headers.length === 0) continue;

        const dataRows = rows.slice(1).filter((r) => r.trim().length > 0);
        if (dataRows.length === 0) continue;

        const tableName = inferTableName(filename, sheetName);
        const totalRows = dataRows.length;
        let chunksCreated = 0;

        for (let i = 0; i < dataRows.length; i += ROWS_PER_CHUNK) {
            const batchRows = dataRows.slice(i, i + ROWS_PER_CHUNK);
            const chunkRowStart = i + 1;
            const chunkRowEnd = i + batchRows.length;

            const content = buildStructuredContent(tableName, headers, batchRows);
            const embeddingText = buildEmbeddingText(headers, batchRows, tableName);

            const embedding = await generateEmbedding(embeddingText);
            if (!embedding || embedding.length === 0) continue;

            await DocumentChunk.create({
                filename,
                type: "table",
                content,
                embedding,
                section: sectionName,
                tableMetadata: {
                    tableName,
                    headers,
                    totalRows,
                    chunkRowStart,
                    chunkRowEnd,
                },
            });
            chunksCreated++;
        }
        console.log(`📊 Table "${tableName}": ${totalRows} rows -> ${chunksCreated} chunks`);
    }
}

async function storeOtherChunks(blocks, filename, type) {
    const sectionName = "IMAGE";
    const chunkSize = 1500;
    const overlap = 200;
    for (const block of blocks) {
        if (!block || block.trim().length < 10) continue;
        for (let i = 0; i < block.length; i += chunkSize - overlap) {
            const chunk = block.slice(i, i + chunkSize);
            const embedding = await generateEmbedding(chunk);
            if (!embedding || embedding.length === 0) continue;
            await DocumentChunk.create({ filename, type, content: chunk, embedding, section: sectionName });
        }
    }
}

function parseHtmlTables(html) {
    const stripTags = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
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
                rows.push(cells.join(" | "));
            }
        }
        if (rows.length > 0) tables.push(rows.join("\n"));
    }
    return tables;
}

router.post("/upload", upload.single("file"), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });
        const filename = req.file.originalname;
        const filepath = req.file.path;
        const mimetype = req.file.mimetype;
        const fileBuffer = fs.readFileSync(filepath);
        let extractedTextBlocks = [];
        let extractedTables = [];
        let extractedImages = [];

        if (mimetype === "text/plain") {
            extractedTextBlocks.push(fileBuffer.toString("utf-8"));
        } else if (mimetype.includes("wordprocessingml.document")) {
            const [rawResult, htmlResult] = await Promise.all([
                mammoth.extractRawText({ buffer: fileBuffer }),
                mammoth.convertToHtml({ buffer: fileBuffer }),
            ]);
            if (rawResult.value) extractedTextBlocks.push(rawResult.value);
            extractedTables.push(...parseHtmlTables(htmlResult.value || ""));
        } else if (mimetype === "text/csv") {
            extractedTables.push(fileBuffer.toString("utf-8"));
        } else if (mimetype.includes("spreadsheetml.sheet")) {
            const workbook = xlsx.read(fileBuffer, { type: "buffer" });
            for (const sheetName of workbook.SheetNames) {
                const sheet = workbook.Sheets[sheetName];
                const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
                const tableText = rows.filter((r) => r.some((c) => c)).map((row) => row.join(" | ")).join("\n");
                if (tableText.trim().length > 10) await storeTableChunks([tableText], filename, sheetName);
            }
        } else if (mimetype === "application/pdf") {
            const pdfData = await pdf(fileBuffer);
            if (pdfData.text && pdfData.text.trim().length > 50) {
                extractedTextBlocks.push(pdfData.text);
                const groqResult = await extractTablesFromText(pdfData.text);
                extractedTables.push(...groqResult.tables);
                try {
                    const imageBuffers = await extractPageImagesFromPDF(filepath);
                    for (let imgIdx = 0; imgIdx < imageBuffers.length; imgIdx++) {
                        const { buffer, pageNum } = imageBuffers[imgIdx];
                        const [pageFacts, visionResult] = await Promise.all([
                            extractFactsFromImage(buffer, "image/png"),
                            extractStructuredFromImage(buffer, "image/png"),
                        ]);
                        if (pageFacts.length > 0) pageFacts.forEach(f => extractedTextBlocks.push(`[PDF page ${pageNum}]: ${f}`));
                        const rawTexts = (visionResult.textBlocks || []).filter(t => t?.trim().length > 5);
                        if (rawTexts.length > 0) extractedTextBlocks.push(`[PDF page ${pageNum}]: ${rawTexts.join(" | ")}`);
                        extractedImages.push(...(visionResult.imageDescriptions || []).map(d => `[Image page ${pageNum}]: ${d}`));
                    }
                } catch (imgErr) { console.warn("PDF vision extraction failed:", imgErr.message); }
            } else {
                const groqResult = await extractStructuredFromImage(fileBuffer, "image/png");
                extractedTextBlocks.push(...(groqResult.textBlocks || []));
                extractedTables.push(...(groqResult.tables || []));
                extractedImages.push(...(groqResult.imageDescriptions || []));
            }
        } else if (mimetype.startsWith("image/")) {
            const [imageFacts, visionResult] = await Promise.all([
                extractFactsFromImage(fileBuffer, mimetype),
                extractStructuredFromImage(fileBuffer, mimetype),
            ]);
            if (imageFacts.length > 0) extractedTextBlocks.push(...imageFacts);
            extractedTables.push(...(visionResult.tables || []).filter(t => t?.trim().length > 10));
            extractedTextBlocks.push(...(visionResult.textBlocks || []));
            extractedImages.push(...(visionResult.imageDescriptions || []));
        } else {
            return res.status(400).json({ message: "Unsupported file type" });
        }

        const category = req.body.category || "Policies";
        await storeChunksWithSections(extractedTextBlocks, filename);
        await storeTableChunks(extractedTables, filename);
        await storeOtherChunks(extractedImages, filename, "image");
        await Document.create({ filename, filepath: path.resolve(filepath), category, uploadedAt: new Date() });

        res.json({
            message: "File processed successfully",
            textBlocks: extractedTextBlocks.length,
            tables: extractedTables.length,
            images: extractedImages.length,
        });
    } catch (error) {
        console.error("Upload Error:", error);
        res.status(500).json({ message: "Upload failed" });
    }
});

router.get("/documents", async (req, res) => {
    try {
        const docs = await Document.find({}).sort({ uploadedAt: -1 });
        res.json(docs);
    } catch (error) { res.status(500).json({ error: "Failed to fetch documents" }); }
});

router.get("/documents/view/:id", async (req, res) => {
    try {
        const doc = await Document.findById(req.params.id);
        if (!doc) return res.status(404).send("File not found in DB");
        let filePath = doc.filepath;
        if (!fs.existsSync(filePath)) {
            filePath = path.join(path.resolve('uploads'), path.basename(filePath || doc.filename || ""));
        }
        if (!fs.existsSync(filePath)) return res.status(404).send("File missing on server");
        res.sendFile(filePath);
    } catch (err) {
        console.error("View File Error:", err);
        res.status(500).send("Error opening file");
    }
});

router.delete("/documents/:id", async (req, res) => {
    try {
        const doc = await Document.findById(req.params.id);
        if (!doc) return res.status(404).json({ error: "Document not found" });
        if (fs.existsSync(doc.filepath)) fs.unlinkSync(doc.filepath);
        await Document.deleteOne({ _id: req.params.id });
        await DocumentChunk.deleteMany({ filename: doc.filename });
        res.json({ message: "Document deleted successfully" });
    } catch (error) { res.status(500).json({ error: "Delete failed" }); }
});

module.exports = router;
