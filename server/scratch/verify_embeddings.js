const { generateEmbedding } = require('../src/services/embeddingService');

async function test() {
    const text = "Hello world";
    const emb = await generateEmbedding(text);
    console.log("Embedding length:", emb.length);
    console.log("Sample values:", emb.slice(0, 5));
    if (emb.length === 384) {
        console.log("SUCCESS: Embedding dimension is 384");
    } else {
        console.log("FAILURE: Unexpected embedding dimension:", emb.length);
    }
}
test();
