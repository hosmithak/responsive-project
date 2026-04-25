/**
 * embeddingService.js
 * -----------------------------------------------------------------------------
 * Backed by OpenAI's `text-embedding-3-large` model (3072-dim vectors) via the
 * shared `openaiClient` wrapper. The previous local Xenova fallback has been
 * removed — embeddings now come exclusively from OpenAI.
 *
 * IMPORTANT: existing rows in MongoDB embedded with the old 384-dim model are
 * NO LONGER searchable until they are re-indexed. Use:
 *   node server/reindex_embeddings.js --apply
 * to regenerate them.
 */

const { embed } = require('./openaiClient');

/**
 * Generate a dense vector embedding for the given text.
 * Returns [] on failure / missing API key — callers already treat empty
 * arrays as "skip cosine search for this item".
 */
const generateEmbedding = async (text) => embed(text);

module.exports = { generateEmbedding };
