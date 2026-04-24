const mongoose = require('mongoose');
require('dotenv').config();
const { getAnswer } = require('../src/services/answerService');

async function test() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');

        const question = "What is the policy about data protection?";
        console.log(`\n--- Testing Question: "${question}" ---`);
        
        const result = await getAnswer(question);
        
        console.log('\n--- Result Summary ---');
        console.log('Answer:', result.answer);
        console.log('Confidence:', result.confidence);
        console.log('Source:', result.source);
        console.log('Top Chunk Preview:', result.topChunkPreview);
        
        process.exit(0);
    } catch (err) {
        console.error('Test failed:', err);
        process.exit(1);
    }
}

test();
