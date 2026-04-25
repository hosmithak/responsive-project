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
const { parseWithDocling } = require('../services/doclingService');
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
async function storeChunksWithSections(blocks, filename, documentId, parserType = 'default', tags = [], category = 'General') {
  const chunkSize = 2000; // ~500 tokens
  const overlap = 400;    
  const chunks = [];
  for (const block of blocks) {
    const cleanedBlock = block.split('\n')
      .map(line => line.trim().replace(/\s{3,}/g, '   '))
      .join('\n');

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
          documentId,
          filename,
          type: "text",
          content: chunkContent,
          embedding,
          section: section.title,
          parserType,
          metadata: { tags, category }
        });
      }
    }
  }
  return chunks;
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
async function storeTableChunks(blocks, filename, documentId, sheetName = "", parserType = 'default', tags = [], category = 'General') {
  const ROWS_PER_CHUNK = 5;
  const chunks = [];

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

    for (let i = 0; i < dataRows.length; i += ROWS_PER_CHUNK) {
      const chunkRows = dataRows.slice(i, i + ROWS_PER_CHUNK);
      const structuredContent = buildStructuredContent(tableName, headers, chunkRows);
      const embText = buildEmbeddingText(headers, chunkRows, tableName);

      const embedding = await generateEmbedding(embText);
      if (!embedding || embedding.length === 0) continue;

      chunks.push({
        documentId,
        filename,
        type: "table",
        content: structuredContent,
        embedding,
        section: tableName,
        parserType,
        tableMetadata: {
          tableName,
          headers,
          totalRows: dataRows.length,
          chunkRowStart: i + 1,
          chunkRowEnd: i + chunkRows.length,
        },
        metadata: { tags, category }
      });
    }
  }
  return chunks;
}

// Helper: Store Other Chunks (Images/etc)
async function storeOtherChunks(blocks, filename, documentId, type, parserType = 'default', tags = [], category = 'General') {
  const chunks = [];
  for (const content of blocks) {
    if (!content || content.trim().length < 10) continue;
    const embedding = await generateEmbedding(content);
    if (!embedding || embedding.length === 0) continue;

    chunks.push({
      documentId,
      filename,
      type,
      content,
      embedding,
      section: type.toUpperCase(),
      parserType,
      metadata: { tags, category }
    });
  }
  return chunks;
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
    
    const tags = req.body.tags ? req.body.tags.split(',').map(t => t.trim()) : [];
    const category = req.body.category || 'General';

    // 1. Initial Document Record
    const doc = await Document.create({
      filename,
      filepath: path.resolve(filepath),
      fileType: ext === 'png' || ext === 'jpg' || ext === 'jpeg' ? 'image' : ext,
      category,
      tags,
      uploadedBy: req.user.id,
      uploadedAt: new Date()
    });

    // 2. Run Both Pipelines in Parallel
    console.log(`[Pipeline] Starting parallel ingestion for: ${filename}`);
    
    const results = await Promise.allSettled([
      // Pipeline 1: Default
      (async () => {
        try {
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
                const tableChunks = await storeTableChunks([tableText], filename, doc._id, sheetName, 'default', tags, category);
                if (tableChunks.length > 0) await DocumentChunk.insertMany(tableChunks);
              }
            }
          } else if (mimetype === "application/pdf") {
            const pdfText = await extractTextFromPDF(filepath);
            if (pdfText && pdfText.trim().length > 50) {
              extractedTextBlocks.push(pdfText);
              const groqResult = await extractTablesFromText(pdfText);
              extractedTables.push(...groqResult.tables);
            }
            try {
              const imageBuffers = await extractPageImagesFromPDF(filepath);
              for (let imgIdx = 0; imgIdx < imageBuffers.length; imgIdx++) {
                const { buffer, pageNum } = imageBuffers[imgIdx];
                if (imgIdx > 0) await new Promise((r) => setTimeout(r, 1000));
                const [pageFacts, visionResult] = await Promise.all([
                  extractFactsFromImage(buffer, "image/png"),
                  extractStructuredFromImage(buffer, "image/png"),
                ]);
                if (pageFacts.length > 0) pageFacts.forEach(f => extractedTextBlocks.push(`[PDF page ${pageNum}]: ${f}`));
                const rawTexts = (visionResult.textBlocks || []).filter(t => t?.trim().length > 5);
                if (rawTexts.length > 0) extractedTextBlocks.push(`[PDF page ${pageNum}]: ${rawTexts.join(" | ")}`);
                const tables = (visionResult.tables || []).filter(t => t?.trim().length > 10);
                if (tables.length > 0) extractedTables.push(...tables);
                const descriptions = (visionResult.imageDescriptions || []).map(d => `[Image page ${pageNum}]: ${d}`);
                if (descriptions.length > 0) extractedImages.push(...descriptions);
              }
            } catch (imgErr) { console.warn("PDF image extraction failed:", imgErr.message); }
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
          }

          const textChunks = await storeChunksWithSections(extractedTextBlocks, filename, doc._id, 'default', tags, category);
          const tableChunks = await storeTableChunks(extractedTables, filename, doc._id, "", 'default', tags, category);
          const imageChunks = await storeOtherChunks(extractedImages, filename, doc._id, "image", 'default', tags, category);
          
          const allChunks = [...textChunks, ...tableChunks, ...imageChunks];
          if (allChunks.length > 0) {
            console.log(`[Pipeline] Saving chunks: ${allChunks.length} (Parser: default)`);
            await DocumentChunk.insertMany(allChunks);
          }
          
          return { parser: 'default', status: 'success', chunks: allChunks.length };
        } catch (err) {
          console.error("Default pipeline failed:", err);
          return { parser: 'default', status: 'failed', error: err.message };
        }
      })(),

      // Pipeline 2: Docling
      (async () => {
        try {
          const doclingResult = await parseWithDocling(path.resolve(filepath), filename);
          if (!doclingResult) throw new Error("Docling service returned null");

          let doclingChunks = [];

          // Sections
          for (const section of (doclingResult.sections || [])) {
            if (!section.content || section.content.trim().length < 10) continue;
            const embedding = await generateEmbedding(section.content);
            if (embedding && embedding.length > 0) {
              doclingChunks.push({
                documentId: doc._id, filename, type: 'text', content: section.content,
                embedding, section: section.title || 'General', parserType: 'docling',
                metadata: { tags, category }
              });
            }
          }

          // Tables
          for (const table of (doclingResult.tables || [])) {
            if (!table.content || table.content.trim().length < 10) continue;
            const embedding = await generateEmbedding(table.content);
            if (embedding && embedding.length > 0) {
              doclingChunks.push({
                documentId: doc._id, filename, type: 'table', content: table.content,
                embedding, section: table.title || 'TABLE', parserType: 'docling',
                metadata: { tags, category }
              });
            }
          }

          // Text blocks
          for (const block of (doclingResult.text_blocks || [])) {
            if (!block.content || block.content.trim().length < 10) continue;
            const embedding = await generateEmbedding(block.content);
            if (embedding && embedding.length > 0) {
              doclingChunks.push({
                documentId: doc._id, filename, type: 'text', content: block.content,
                embedding, section: 'General', parserType: 'docling',
                metadata: { tags, category }
              });
            }
          }

          if (doclingChunks.length > 0) {
            console.log(`[Pipeline] Saving chunks: ${doclingChunks.length} (Parser: docling)`);
            await DocumentChunk.insertMany(doclingChunks);
          }

          return { parser: 'docling', status: 'success', chunks: doclingChunks.length };
        } catch (err) {
          console.error("Docling pipeline failed:", err);
          return { parser: 'docling', status: 'failed', error: err.message };
        }
      })()
    ]);

    const defaultResult = results[0].status === 'fulfilled' ? results[0].value : { status: 'error' };
    const doclingResult = results[1].status === 'fulfilled' ? results[1].value : { status: 'error' };

    res.json({
      message: "Document processed successfully",
      document: doc,
      defaultChunks: defaultResult.chunks || 0,
      doclingChunks: doclingResult.chunks || 0,
      status: {
        default: defaultResult.status,
        docling: doclingResult.status
      }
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

// ─── GET /api/library/debug/compare/:filename ── Compare Parsers ────────────
router.get('/debug/compare/:filename', protect, async (req, res) => {
  try {
    const filename = decodeURIComponent(req.params.filename);

    const defaultChunks = await DocumentChunk.find(
      { filename, parserType: { $in: ['default', null] } },
      { content: 1, type: 1, section: 1, parserType: 1 }
    );
    const doclingChunks = await DocumentChunk.find(
      { filename, parserType: 'docling' },
      { content: 1, type: 1, section: 1, parserType: 1 }
    );

    res.json({
      filename,
      defaultChunks: defaultChunks.length,
      doclingChunks: doclingChunks.length,
      sampleDefault: defaultChunks.slice(0, 5).map(c => ({
        content: c.content?.slice(0, 200) + '...',
        type: c.type,
        section: c.section
      })),
      sampleDocling: doclingChunks.slice(0, 5).map(c => ({
        content: c.content?.slice(0, 200) + '...',
        type: c.type,
        section: c.section
      }))
    });
  } catch (error) {
    res.status(500).json({ message: 'Compare failed', error: error.message });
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

// ─── DEBUG APIs (Fixed & Enhanced) ──────────────────────────────────────────

// GET /api/library/debug/chunks
router.get('/debug/chunks', protect, async (req, res) => {
  try {
    const totalChunks = await DocumentChunk.countDocuments();
    const defaultChunks = await DocumentChunk.countDocuments({ parserType: 'default' });
    const doclingChunks = await DocumentChunk.countDocuments({ parserType: 'docling' });
    const sample = await DocumentChunk.find().limit(5);

    res.json({
      totalChunks,
      defaultChunks,
      doclingChunks,
      sample
    });
  } catch (error) {
    res.status(500).json({ message: 'Debug failed', error: error.message });
  }
});

// GET /api/library/debug/chunks/:filename
router.get('/debug/chunks-by-file/:filename', protect, async (req, res) => {
  try {
    const filename = decodeURIComponent(req.params.filename);
    const chunks = await DocumentChunk.find({ filename });
    res.json({ filename, count: chunks.length, chunks });
  } catch (error) {
    res.status(500).json({ message: 'Debug failed', error: error.message });
  }
});

// DELETE /api/library/debug/clear-documents
router.delete('/debug/clear-documents', protect, async (req, res) => {
  try {
    await DocumentChunk.deleteMany({});
    res.json({ message: 'DocumentChunks collection cleared successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Clear failed', error: error.message });
  }
});

// ─── POST /api/library/usage ────────────────────────────────────────────────
router.post('/usage', protect, async (req, res) => {
    try {
        const { id, type } = req.body;
        const updated = await updateUsage(id, type);
        if (!updated) return res.status(404).json({ message: 'Item not found' });
        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Usage update failed', error: error.message });
    }
});

// ─── POST /api/library/rate ─────────────────────────────────────────────────
router.post('/rate', protect, async (req, res) => {
    try {
        const { id, type, rating } = req.body;
        const updated = await updateRating(id, type, rating);
        if (!updated) return res.status(404).json({ message: 'Item not found' });
        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Rating update failed', error: error.message });
    }
});

module.exports = router;
