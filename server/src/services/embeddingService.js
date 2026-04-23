const { pipeline } = require('@xenova/transformers');

let extractor = null;

/**
 * Generates a 384-dimensional dense vector embedding for the given text
 * using the Xenova/all-MiniLM-L6-v2 model.
 */
const generateEmbedding = async (text) => {
    try {
        if (!extractor) {
            console.log('Loading embedding model...');
            extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
            console.log('Embedding model loaded');
        }

        const output = await extractor(text, { pooling: 'mean', normalize: true });
        return Array.from(output.data);
    } catch (error) {
        console.error('Embedding generation failed:', error);
        return [];
    }
};

module.exports = { generateEmbedding };
