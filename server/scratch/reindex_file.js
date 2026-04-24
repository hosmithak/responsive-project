const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const Document = require('../src/models/Document');
const DocumentChunk = require('../src/models/DocumentChunk');
const { extractTextFromPDF } = require('../src/services/pdfTextExtractor');
const { generateEmbedding } = require('../src/services/embeddingService');

// RE-IMPLEMENTED logic from libraryRoutes.js to ensure consistency
function splitByHeadings(text) {
  const headingRegex = /^(\d+\.\s*)?([A-Z][A-Z\s\d\(\)]{2,}|[A-Z][a-z]+\s?[A-Z][a-zA-Z\s\d\(\)]{1,})$/;
  const lines = text.split('\n');
  const sections = [];
  let currentSection = { title: 'General', content: '' };

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;
    if (headingRegex.test(line)) {
      if (currentSection.content.trim().length > 0) {
        sections.push(currentSection);
      }
      currentSection = { title: line, content: '' };
    } else {
      currentSection.content += line + '\n';
    }
  }
  sections.push(currentSection);
  return sections;
}

async function reindex() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');

        const filename = "SM";
        const doc = await Document.findOne({ filename: { $regex: filename, $options: 'i' } });
        if (!doc) {
            console.error('Document not found in DB');
            process.exit(1);
        }

        console.log(`Re-indexing ${doc.filename}...`);
        
        // 1. Delete old chunks
        await DocumentChunk.deleteMany({ documentId: doc._id });
        console.log('Old chunks deleted.');

        // 2. Extract text again
        const extractedText = await extractTextFromPDF(doc.filepath);
        if (!extractedText) {
            console.error('Extraction failed');
            process.exit(1);
        }

        // 3. Process blocks with NEW logic
        const blocks = [extractedText];
        const chunkSize = 1000;
        const overlap = 250;

        for (const block of blocks) {
            const cleanedBlock = block.split('\n')
                .map(line => line.trim().replace(/\s{3,}/g, '   '))
                .join('\n');

            const sections = splitByHeadings(cleanedBlock);
            console.log(`Found ${sections.length} sections.`);

            for (const section of sections) {
                const text = section.content;
                if (!text || text.trim().length < 10) continue;
                
                for (let i = 0; i < text.length; i += chunkSize - overlap) {
                    const chunk = text.slice(i, i + chunkSize);
                    if (chunk.length < 50 && i > 0) continue;

                    const embedding = await generateEmbedding(chunk);
                    if (!embedding || embedding.length === 0) continue;
                    
                    await DocumentChunk.create({
                        documentId: doc._id,
                        filename: doc.filename,
                        type: "text",
                        content: chunk,
                        embedding,
                        section: section.title
                    });
                }
            }
        }

        console.log('Re-indexing COMPLETE.');
        process.exit(0);
    } catch (err) {
        console.error('Re-index failed:', err);
        process.exit(1);
    }
}

reindex();
