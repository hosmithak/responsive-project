const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const mammoth = require('mammoth');
const { extractTextFromPDF } = require('./pdfTextExtractor');
const { extractQuestionsFromText } = require('./rfpService');
const { getAnswer } = require('./answerService');

/**
 * Main service to process an uploaded RFP file, extract questions, 
 * find answers, and generate an updated Excel file.
 */
async function processAutomatedRfp(filePath, originalName) {
    try {
        const ext = path.extname(originalName).toLowerCase();
        let text = '';

        // 1. Extract raw text based on file type
        if (ext === '.pdf') {
            text = await extractTextFromPDF(filePath);
        } else if (ext === '.docx') {
            const result = await mammoth.extractRawText({ path: filePath });
            text = result.value;
        } else if (ext === '.txt' || ext === '.csv') {
            text = fs.readFileSync(filePath, 'utf8');
        } else if (ext === '.xlsx' || ext === '.xls') {
            const workbook = xlsx.readFile(filePath);
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            text = xlsx.utils.sheet_to_txt(sheet);
        } else {
            throw new Error(`Unsupported file type: ${ext}`);
        }

        // 2. Extract unique questions using LLM
        const questions = await extractQuestionsFromText(text);
        if (!questions || questions.length === 0) {
            return { questions: [], excelPath: null };
        }

        // 3. Retrieve answers for each question in parallel
        const processedResults = await Promise.all(questions.map(async (q) => {
            const result = await getAnswer(q);
            return {
                question: q,
                answer: result.answer,
                confidence: (result.confidence * 100).toFixed(0) + '%',
                source: result.references?.join(', ') || 'AI generated'
            };
        }));

        // 4. Generate Excel file
        const dataForExcel = processedResults.map((r, i) => ({
            'S.No': i + 1,
            'Question': r.question,
            'Answer': r.answer,
            'Confidence': r.confidence,
            'Reference': r.source
        }));

        const ws = xlsx.utils.json_to_sheet(dataForExcel);
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, ws, 'RFP Answers');

        const fileName = `RFP_Results_${Date.now()}.xlsx`;
        const outputDir = path.join(__dirname, '../../uploads/generated');
        if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
        
        const outputPath = path.join(outputDir, fileName);
        xlsx.writeFile(wb, outputPath);

        // Return results and the relative path for the frontend
        return {
            questions: processedResults,
            excelPath: `/uploads/generated/${fileName}`
        };

    } catch (error) {
        console.error('Automated RFP processing failed:', error);
        throw error;
    }
}

module.exports = { processAutomatedRfp };
