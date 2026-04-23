require('dotenv').config({ path: './server/.env' });
const fs = require('fs');
const { extractQuestionsLLM } = require('./server/src/services/extractionService');

async function runTest() {
    console.log('Reading sample_rfp.txt...');
    const text = fs.readFileSync('./sample_rfp.txt', 'utf8');

    console.log('Running LLM Extraction...');
    const questions = await extractQuestionsLLM(text);

    console.log('--- Extracted Questions ---');
    console.log(JSON.stringify(questions, null, 2));
    console.log('Count:', questions.length);
}

runTest().catch(console.error);
