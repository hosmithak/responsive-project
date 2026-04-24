const express = require('express');
const router = express.Router();
const multer = require('multer');
const mammoth = require('mammoth');
const xlsx = require('xlsx');
const fs = require('fs');
const path = require('path');
const { protect } = require('../middleware/authMiddleware');
const { generateEmbedding } = require('../services/embeddingService');
const { extractStructuredFromImage, extractTablesFromText, extractFactsFromImage } = require('../services/groqVisionService');
const { extractTextFromPDF } = require('../services/pdfTextExtractor');
const { extractPageImagesFromPDF } = require('../services/pdfImageExtractor');
const { hybridSearch, updateUsage, updateRating } = require('../services/libraryService');
const QAPair = require('../models/QAPair');
const Document = require('../models/Document');
const DocumentChunk = require('../models/DocumentChunk');

// Multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.resolve('uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname),
});
const upload = multer({ storage });

// Helper: Split by Headings
function splitByHeadings(text) {
  const lines = text.split("\n");
  const sections = [];
  let currentSection = { title: "General", content: "" };
  // More inclusive regex: Matches "3. SECTION NAME", "SECTION NAME", "Heading Name"
  const headingRegex = /^(\d+\.\s*)?([A-Z][A-Z\s\d\(\)]{2,}|[A-Z][a-z]+\s?[A-Z][a-zA-Z\s\d\(\)]{1,})$/;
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

// Helper: Store Text Chunks
async function storeChunksWithSections(blocks, filename, documentId) {
  const chunkSize = 1000; // Increased
  const overlap = 250;    // Increased overlap to ensure context preservation
  for (const block of blocks) {
    // Clean up excessive whitespace from layout extraction while keeping lines
    const cleanedBlock = block.split('\n')
      .map(line => line.trim().replace(/\s{3,}/g, '   ')) // collapse wide gaps but keep some spacing
      .join('\n');

    const sections = splitByHeadings(cleanedBlock);
    for (const section of sections) {
      const text = section.content;
      if (!text || text.trim().length < 10) continue;
      
      // Standard chunking
      for (let i = 0; i < text.length; i += chunkSize - overlap) {
        const chunk = text.slice(i, i + chunkSize);
        if (chunk.length < 50 && i > 0) continue; // Skip tiny trailing chunks

        const embedding = await generateEmbedding(chunk);
        if (!embedding || embedding.length === 0) continue;
        
        await DocumentChunk.create({
          documentId,
          filename,
          type: "text",
          content: chunk,
          embedding,
          section: section.title
        });
      }
    }
  }
}

// Helper: Table Naming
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

// Helper: Build Embedding Text for Tables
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

// Helper: Build Structured Content for Tables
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

// Helper: Store Table Chunks
async function storeTableChunks(blocks, filename, documentId, sheetName = "") {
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

    for (let i = 0; i < dataRows.length; i += ROWS_PER_CHUNK) {
      const batchRows = dataRows.slice(i, i + ROWS_PER_CHUNK);
      const chunkRowStart = i + 1;
      const chunkRowEnd = i + batchRows.length;

      const content = buildStructuredContent(tableName, headers, batchRows);
      const embeddingText = buildEmbeddingText(headers, batchRows, tableName);
      const embedding = await generateEmbedding(embeddingText);
      if (!embedding || embedding.length === 0) continue;

      await DocumentChunk.create({
        documentId,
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
    }
  }
}

// Helper: Store Image Chunks
async function storeOtherChunks(blocks, filename, documentId, type) {
  const sectionName = type.toUpperCase();
  const chunkSize = 1500;
  const overlap = 200;
  for (const block of blocks) {
    if (!block || block.trim().length < 10) continue;
    for (let i = 0; i < block.length; i += chunkSize - overlap) {
      const chunk = block.slice(i, i + chunkSize);
      const embedding = await generateEmbedding(chunk);
      if (!embedding || embedding.length === 0) continue;
      await DocumentChunk.create({
        documentId,
        filename,
        type,
        content: chunk,
        embedding,
        section: sectionName
      });
    }
  }
}

// Helper: Parse HTML Tables for DOCX
function parseHtmlTables(html) {
  const stripTags = (s) =>
    s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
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

// ─── GET /api/library ── Hybrid Search ──────────────────────────────────────
router.get('/', protect, async (req, res) => {
  try {
    const { q, category, tags } = req.query;
    const filters = {};
    if (category) filters.category = category;
    if (tags) filters.tags = { $in: tags.split(',') };
    const results = await hybridSearch(q, filters);
    res.json(results);
  } catch (error) {
    res.status(500).json({ message: 'Search failed', error: error.message });
  }
});

// ─── POST /api/library/qa ── Create Q&A ─────────────────────────────────────
router.post('/qa', protect, async (req, res) => {
  try {
    const { question, answer, category, tags } = req.body;
    if (!question || !answer) return res.status(400).json({ message: 'Question and answer are required' });
    const embedding = await generateEmbedding(`${question} ${answer}`);
    const newItem = new QAPair({
      question,
      answer,
      category: category || 'General',
      tags: Array.isArray(tags) ? tags : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),
      embedding,
      createdBy: req.user.id
    });
    await newItem.save();
    res.status(201).json(newItem);
  } catch (error) {
    res.status(500).json({ message: 'Creation failed', error: error.message });
  }
});

// ─── POST /api/library/qa/bulk ── Bulk Upload Q&A ──────────────────────────
router.post('/qa/bulk', protect, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const filepath = req.file.path;
    const filename = req.file.originalname;
    const ext = path.extname(filename).toLowerCase();
    
    let qaPairs = [];

    if (ext === '.csv') {
      const content = fs.readFileSync(filepath, 'utf8');
      const rows = content.split('\n').map(r => r.split(','));
      // Assume Header: Question, Answer, Category, Tags
      const headers = rows[0].map(h => h.trim().toLowerCase());
      const qIdx = headers.indexOf('question');
      const aIdx = headers.indexOf('answer');
      const cIdx = headers.indexOf('category');
      const tIdx = headers.indexOf('tags');

      if (qIdx === -1 || aIdx === -1) {
        return res.status(400).json({ message: 'CSV must have Question and Answer columns' });
      }

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (row.length < 2) continue;
        qaPairs.push({
          question: row[qIdx]?.trim(),
          answer: row[aIdx]?.trim(),
          category: cIdx !== -1 ? row[cIdx]?.trim() || 'General' : 'General',
          tags: tIdx !== -1 ? row[tIdx]?.split(';').map(t => t.trim()) : []
        });
      }
    } else if (ext === '.xlsx' || ext === '.xls') {
      const workbook = xlsx.readFile(filepath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const data = xlsx.utils.sheet_to_json(worksheet);
      
      qaPairs = data.map(row => {
        const q = row.Question || row.question || row.Q;
        const a = row.Answer || row.answer || row.A;
        if (!q || !a) return null;
        return {
          question: q.toString(),
          answer: a.toString(),
          category: row.Category || row.category || 'General',
          tags: row.Tags || row.tags ? row.Tags.toString().split(',').map(t => t.trim()) : []
        };
      }).filter(Boolean);
    } else {
      return res.status(400).json({ message: 'Unsupported file format. Use CSV or Excel.' });
    }

    // Process and Save with Embeddings
    const savedItems = [];
    for (const item of qaPairs) {
      const embedding = await generateEmbedding(`${item.question} ${item.answer}`);
      const newItem = new QAPair({
        ...item,
        embedding,
        createdBy: req.user.id
      });
      await newItem.save();
      savedItems.push(newItem);
    }

    // Clean up
    fs.unlinkSync(filepath);

    res.status(201).json({
      message: `Successfully imported ${savedItems.length} Q&A pairs`,
      count: savedItems.length
    });
  } catch (error) {
    console.error('Bulk Upload Error:', error);
    res.status(500).json({ message: 'Bulk upload failed', error: error.message });
  }
});

// ─── PUT /api/library/qa/:id ── Update Q&A ──────────────────────────────────
router.put('/qa/:id', protect, async (req, res) => {
  try {
    const { question, answer, category, tags } = req.body;
    const embedding = await generateEmbedding(`${question} ${answer}`);
    const updated = await QAPair.findByIdAndUpdate(
      req.params.id,
      {
        question,
        answer,
        category: category || 'General',
        tags: Array.isArray(tags) ? tags : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),
        embedding
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Q&A pair not found' });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Update failed', error: error.message });
  }
});

// ─── POST /api/library/upload ── Document Upload Pipeline ──────────────────
router.post('/upload', protect, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    const filename = req.file.originalname;
    const filepath = req.file.path;
    const mimetype = req.file.mimetype;
    const fileBuffer = fs.readFileSync(filepath);
    const ext = path.extname(filename).toLowerCase().replace('.', '');

    let extractedTextBlocks = [];
    let extractedTables = [];
    let extractedImages = [];

    // 1. Initial Document Record (to get ID)
    const doc = await Document.create({
      filename,
      filepath: path.resolve(filepath),
      fileType: ext === 'png' || ext === 'jpg' || ext === 'jpeg' ? 'image' : ext,
      category: req.body.category || 'General',
      tags: req.body.tags ? req.body.tags.split(',').map(t => t.trim()) : [],
      uploadedBy: req.user.id,
      uploadedAt: new Date()
    });

    // 2. Content Extraction based on type
    if (mimetype === "text/plain") {
      extractedTextBlocks.push(fileBuffer.toString("utf-8"));
    } else if (mimetype.includes("wordprocessingml.document")) {
      const [rawResult, htmlResult] = await Promise.all([
        mammoth.extractRawText({ buffer: fileBuffer }),
        mammoth.convertToHtml({ buffer: fileBuffer }),
      ]);
      if (rawResult.value) extractedTextBlocks.push(rawResult.value);
      const docxTables = parseHtmlTables(htmlResult.value || "");
      extractedTables.push(...docxTables);
    } else if (mimetype === "text/csv") {
      extractedTables.push(fileBuffer.toString("utf-8"));
    } else if (mimetype.includes("spreadsheetml.sheet")) {
      const workbook = xlsx.read(fileBuffer, { type: "buffer" });
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        const tableText = rows
          .filter((r) => r.some((c) => c !== null && c !== undefined && c !== ""))
          .map((row) => row.join(" | "))
          .join("\n");
        if (tableText.trim().length > 10) {
          await storeTableChunks([tableText], filename, doc._id, sheetName);
        }
      }
      extractedTables = []; // already stored
    } else if (mimetype === "application/pdf") {
      console.log(`[Pipeline] Processing PDF: ${filename}`);
      const pdfText = await extractTextFromPDF(filepath);
      const hasText = pdfText && pdfText.trim().length > 50;
      
      if (hasText) {
        console.log(`[Pipeline] Text detected in PDF (${pdfText.length} chars)`);
        extractedTextBlocks.push(pdfText);
        const groqResult = await extractTablesFromText(pdfText);
        extractedTables.push(...groqResult.tables);
        console.log(`[Pipeline] Extracted ${groqResult.tables.length} tables from text`);
      } else {
        console.log(`[Pipeline] No selectable text in PDF. Falling back to Vision OCR for ALL pages.`);
      }

      // Always try to extract images/tables from pages via Vision (as fallback or supplement)
      try {
        const imageBuffers = await extractPageImagesFromPDF(filepath);
        console.log(`[Pipeline] Extracted ${imageBuffers.length} page images from PDF`);
        
        for (let imgIdx = 0; imgIdx < imageBuffers.length; imgIdx++) {
          const { buffer, pageNum } = imageBuffers[imgIdx];
          console.log(`[Pipeline] Vision processing page ${pageNum}/${imageBuffers.length}...`);
          
          if (imgIdx > 0) await new Promise((r) => setTimeout(r, 1500)); // Rate limit buffer
          
          const [pageFacts, visionResult] = await Promise.all([
            extractFactsFromImage(buffer, "image/png"),
            extractStructuredFromImage(buffer, "image/png"),
          ]);
          
          if (pageFacts.length > 0) {
            console.log(`[Pipeline] Page ${pageNum}: Found ${pageFacts.length} facts`);
            pageFacts.forEach(f => extractedTextBlocks.push(`[PDF page ${pageNum}]: ${f}`));
          }
          
          const rawTexts = (visionResult.textBlocks || []).filter(t => t?.trim().length > 5);
          if (rawTexts.length > 0) {
            extractedTextBlocks.push(`[PDF page ${pageNum}]: ${rawTexts.join(" | ")}`);
          }
          
          const tables = (visionResult.tables || []).filter(t => t?.trim().length > 10);
          if (tables.length > 0) {
            console.log(`[Pipeline] Page ${pageNum}: Found ${tables.length} tables via vision`);
            extractedTables.push(...tables);
          }
          
          const descriptions = (visionResult.imageDescriptions || []).map(d => `[Image page ${pageNum}]: ${d}`);
          if (descriptions.length > 0) extractedImages.push(...descriptions);
        }
      } catch (imgErr) {
        console.warn(" [Pipeline] PDF image extraction failed:", imgErr.message);
      }
    } else if (mimetype.startsWith("image/")) {
      const [imageFacts, visionResult] = await Promise.all([
        extractFactsFromImage(fileBuffer, mimetype),
        extractStructuredFromImage(fileBuffer, mimetype),
      ]);
      if (imageFacts.length > 0) extractedTextBlocks.push(...imageFacts);
      const imageTables = (visionResult.tables || []).filter((t) => t?.trim().length > 10);
      if (imageTables.length > 0) extractedTables.push(...imageTables);
      extractedTextBlocks.push(...(visionResult.textBlocks || []));
      extractedImages.push(...(visionResult.imageDescriptions || []));
    } else {
      return res.status(400).json({ message: "Unsupported file type" });
    }

    // 3. Process and Store Chunks
    console.log(`[Pipeline] Final counts - Text: ${extractedTextBlocks.length}, Tables: ${extractedTables.length}, Images: ${extractedImages.length}`);
    
    await storeChunksWithSections(extractedTextBlocks, filename, doc._id);
    await storeTableChunks(extractedTables, filename, doc._id);
    await storeOtherChunks(extractedImages, filename, doc._id, "image");

    const totalChunks = await DocumentChunk.countDocuments({ documentId: doc._id });
    console.log(`[Pipeline] Completed. Total chunks stored: ${totalChunks}`);

    res.json({
      message: "File processed successfully",
      document: doc,
      totalChunks,
      textChunks: extractedTextBlocks.length,
      tableChunks: extractedTables.length,
      imageChunks: extractedImages.length,
    });
  } catch (error) {
    console.error("Upload Error:", error);
    res.status(500).json({ message: "Upload failed", error: error.message });
  }
});

// ─── GET /api/library/document/view/:id ──────────────────────────────────────
router.get('/document/view/:id', protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).send('File not found');
    let filePath = doc.filepath;
    if (!fs.existsSync(filePath)) {
      filePath = path.join(path.resolve('uploads'), path.basename(doc.filepath));
    }
    if (!fs.existsSync(filePath)) return res.status(404).send('File missing on server');
    res.sendFile(filePath);
  } catch (err) {
    res.status(500).send('Error opening file');
  }
});

// ─── GET /api/library/document/download/:id ──────────────────────────────────
router.get('/document/download/:id', protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    
    let filePath = doc.filepath;
    if (!fs.existsSync(filePath)) {
      filePath = path.join(path.resolve('uploads'), path.basename(filePath));
    }
    
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'File missing on server' });
    
    // Explicitly use res.download as requested
    res.download(filePath, doc.filename);
  } catch (error) {
    res.status(500).json({ message: 'Download failed' });
  }
});

// ─── DELETE /api/library/document/:id ───────────────────────────────────────
router.delete('/document/:id', protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    // 1. Delete physical file
    if (doc.filepath && fs.existsSync(doc.filepath)) {
      fs.unlinkSync(doc.filepath);
    }

    // 2. Delete all related chunks
    await DocumentChunk.deleteMany({ documentId: doc._id });

    // 3. Delete document record
    await Document.deleteOne({ _id: doc._id });

    res.json({ message: 'Document and related chunks deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// ─── DELETE /api/library/qa/:id ─────────────────────────────────────────────
router.delete('/qa/:id', protect, async (req, res) => {
  try {
    const result = await QAPair.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ message: 'Q&A pair not found' });
    res.json({ message: 'Q&A pair deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// ─── GET /api/library/document/:id/chunks ───────────────────────────────────
router.get('/document/:id/chunks', protect, async (req, res) => {
  try {
    const chunks = await DocumentChunk.find({ documentId: req.params.id }).sort({ 
      'metadata.page': 1, 
      'metadata.position': 1,
      createdAt: 1 
    });
    res.json(chunks);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch chunks' });
  }
});

// ─── GET /api/debug/embeddings ──────────────────────────────────────────────
router.get("/debug/embeddings", protect, async (req, res) => {
  try {
    const total = await DocumentChunk.countDocuments();
    const withEmbedding = await DocumentChunk.countDocuments({ "embedding.0": { $exists: true } });
    const samples = await DocumentChunk.find(
      { "embedding.0": { $exists: true } },
      { filename: 1, type: 1, section: 1, content: 1, embedding: 1 }
    ).limit(5);

    res.json({
      summary: {
        totalChunks: total,
        chunksWithEmbedding: withEmbedding,
        chunksWithoutEmbedding: total - withEmbedding,
        embeddingDimensions: samples[0]?.embedding?.length || 0,
      },
      sampleChunks: samples.map((c) => ({
        _id: c._id,
        filename: c.filename,
        type: c.type,
        section: c.section,
        contentPreview: c.content?.slice(0, 120) + "...",
        embeddingLength: c.embedding?.length,
        embeddingFirst5Values: c.embedding?.slice(0, 5),
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/library/usage ────────────────────────────────────────────────
router.post('/usage', protect, async (req, res) => {
    try {
        const { id, type } = req.body;
        const updated = await updateUsage(id, type);
        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Usage update failed' });
    }
});

// ─── POST /api/library/rate ─────────────────────────────────────────────────
router.post('/rate', protect, async (req, res) => {
    try {
        if (!response) return "⚠️ Error: AI model was unable to process the request (likely an API key or connectivity issue). Please check your settings.";

        const data = await response.json();
        if (!data.choices || !data.choices[0]) return "⚠️ Error: AI model returned an empty response. Please try again.";

        return data.choices[0].message.content;
    } catch (error) {
        console.error('Chat generation failed:', error);
        return `⚠️ Error: Chat generation failed due to a server error: ${error.message}`;
    }
});

module.exports = router;
