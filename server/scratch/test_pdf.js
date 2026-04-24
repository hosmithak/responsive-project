const fs = require('fs');
const path = require('path');
const pdf = require('pdf-parse');

async function testPipeline(target) {
    try {
        const filePath = path.join(__dirname, '..', target);
        console.log(`Testing pipeline for: ${filePath}`);
        if (!fs.existsSync(filePath)) {
            console.error("FILE NOT FOUND:", filePath);
            return;
        }
        const fileBuffer = fs.readFileSync(filePath);
        const pdfData = await pdf(fileBuffer);
        console.log(`PDF Text Length: ${pdfData.text?.length || 0}`);
        console.log(`PDF Text Preview: ${pdfData.text?.slice(0, 100).replace(/\n/g, ' ')}`);
        
        const hasText = pdfData.text && pdfData.text.trim().length > 50;
        console.log(`hasText: ${hasText}`);
    } catch (err) {
        console.error("PIPELINE ERROR:", err);
    }
}

const target = process.argv[2] || 'uploads/1777006314069-Text+Image+Table.pdf';
testPipeline(target);
