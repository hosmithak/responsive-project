const fs = require('fs');
const path = require('path');
const { PDFParse } = require('pdf-parse');

async function test() {
    try {
        const parser = new PDFParse();
        const fileBuffer = fs.readFileSync(path.join(__dirname, '../uploads/1777008027454-Text+Image+Table.pdf'));
        const data = await parser.parse(fileBuffer);
        console.log('Text length:', data.text?.length);
        console.log('Preview:', data.text?.slice(0, 100));
    } catch (err) {
        console.error(err);
    }
}
test();
