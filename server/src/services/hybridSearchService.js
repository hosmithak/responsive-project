/**
 * hybridSearchService.js
 * -----------------------------------------------------------------------------
 * Production-grade retrieval over `documentchunks` and `qapairs`. Combines
 *
 *   1. SEMANTIC vector search   ($vectorSearch — Atlas Vector Search, cosine)
 *   2. LEXICAL BM25 search      ($search        — Atlas Search, Lucene BM25)
 *
 * and fuses their per-collection rankings with Reciprocal Rank Fusion (RRF):
 *
 *      score(d) = Σ  1 / (RRF_K + rank_l(d))
 *               l ∈ lists
 *
 * RRF is constant-time, handles heterogeneous score scales (0…1 cosine vs
 * Lucene's unbounded BM25), and is the de-facto industry hybrid baseline
 * (Microsoft Bing / Vespa / Elastic learned-to-rank docs).
 *
 * Production characteristics
 * --------------------------
 *  • All ranking happens in MongoDB — Node only sees the top-K candidates,
 *    so memory & CPU stay constant regardless of corpus size.
 *  • Both passes run in parallel via `Promise.all`.
 *  • If either Atlas index is missing the corresponding pass returns [] but
 *    the other still wins — no crash. A one-time graceful fallback to the
 *    legacy in-memory cosine kicks in only when BOTH passes return empty
 *    on the very first call (development bootstrap).
 *  • Per-process query-embedding cache via `lfuCache` so repeating the same
 *    question doesn't re-embed.
 *
 * Required Atlas index definitions are documented in
 * `server/ATLAS_INDEX_SETUP.md` — apply them once in the Atlas console.
 */

const QAPair = require('../models/QAPair');
const DocumentChunk = require('../models/DocumentChunk');
const { generateEmbedding } = require('./embeddingService');
const { cosineSimilarity } = require('./matchingService');
const { cacheGet, cachePut } = require('./lfuCache');

// Reciprocal Rank Fusion constant — 60 is the canonical value from the
// original RRF paper (Cormack, Clarke, Buettcher 2009) and what Microsoft /
// Elastic ship in production.
const RRF_K = 60;

// Atlas index names. Exposed as env vars so ops can rename without redeploys.
const VECTOR_INDEX_CHUNK = process.env.ATLAS_VECTOR_INDEX_CHUNK || 'documentchunks_vector_index';
const VECTOR_INDEX_QA    = process.env.ATLAS_VECTOR_INDEX_QA    || 'qapairs_vector_index';
const BM25_INDEX_CHUNK   = process.env.ATLAS_BM25_INDEX_CHUNK   || 'documentchunks_text_index';
const BM25_INDEX_QA      = process.env.ATLAS_BM25_INDEX_QA      || 'qapairs_text_index';

// How many candidates each retrieval method contributes before fusion.
const VECTOR_TOP_K = 50;
const BM25_TOP_K   = 50;

/**
 * Cache the OpenAI query embedding so repeating the same question doesn't
 * re-hit the embeddings endpoint. We deliberately reuse the existing LFU
 * cache (`lfuCache.js`) instead of adding a second cache layer.
 */
async function embedWithCache(query) {
    const key = `__emb__:${query}`;
    const cached = cacheGet(key);
    if (cached?.vec) return cached.vec;
    const vec = await generateEmbedding(query);
    if (Array.isArray(vec) && vec.length > 0) {
        cachePut(key, null, null, false);  // touch — keeps the slot warm
        // Stash the actual vector as a sidecar property on the cached entry
        const entry = cacheGet(key) || {};
        entry.vec = vec;
        cachePut(key, entry.answer || null, entry.sources || null, !!entry.multiDoc);
    }
    return vec;
}

/* ─── Atlas pipelines ────────────────────────────────────────────────── */

function buildVectorPipeline({ indexName, queryVector, path = 'embedding', limit = VECTOR_TOP_K, filter }) {
    const stage = {
        index: indexName,
        path,
        queryVector,
        numCandidates: Math.max(limit * 4, 100),
        limit,
    };
    if (filter && Object.keys(filter).length > 0) stage.filter = filter;
    return [{ $vectorSearch: stage }];
}

function buildBM25Pipeline({ indexName, query, fields, limit = BM25_TOP_K }) {
    return [
        {
            $search: {
                index: indexName,
                text: { query, path: fields },
            },
        },
        { $limit: limit },
        { $addFields: { _bm25Score: { $meta: 'searchScore' } } },
    ];
}

async function safeAggregate(Model, pipeline, label) {
    try {
        return await Model.aggregate(pipeline);
    } catch (err) {
        // Atlas returns a specific error code when the named index doesn't
        // exist. Treat it as "feature off" and let the caller fall through.
        if (/index .* (?:not|cannot)/i.test(err.message || '') ||
            err.codeName === 'IndexNotFound' ||
            err.code === 27 ||
            err.message?.includes('$search')) {
            console.warn(`[hybridSearch] ${label} skipped: ${err.message?.slice(0, 200)}`);
            return [];
        }
        console.error(`[hybridSearch] ${label} failed:`, err.message);
        return [];
    }
}

/* ─── Reciprocal Rank Fusion ─────────────────────────────────────────── */

/**
 * Merge an arbitrary number of ranked lists into one. Items are matched by
 * their stringified `_id` so the same document recovers contributions from
 * every list it appears in.
 */
function fuseWithRRF(lists, { k = RRF_K, topN = 10 } = {}) {
    const scores = new Map();   // id → { doc, score, sources: { vector?, bm25? } }
    for (const list of lists) {
        if (!Array.isArray(list?.items)) continue;
        list.items.forEach((doc, rank) => {
            const id = String(doc._id);
            const inc = 1 / (k + rank + 1);   // rank is 0-based, formula is 1-based
            const existing = scores.get(id);
            if (existing) {
                existing.score += inc;
                existing.sources[list.label] = rank + 1;
            } else {
                scores.set(id, {
                    doc,
                    score: inc,
                    sources: { [list.label]: rank + 1 },
                });
            }
        });
    }
    return [...scores.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, topN);
}

/* ─── Public API ─────────────────────────────────────────────────────── */

/**
 * Run hybrid retrieval over both QAPair and DocumentChunk collections.
 *
 * @param {string} query
 * @param {object} [opts]
 * @param {number} [opts.topChunks=4]   Final chunks to return.
 * @param {number} [opts.topQAs=3]      Final Q&A pairs to return.
 * @param {object} [opts.chunkFilter]   Mongo filter forwarded to vector pass.
 * @returns {Promise<{
 *   query: string,
 *   chunks: Array<{ doc, score, sources }>,
 *   qaPairs: Array<{ doc, score, sources }>,
 *   methodsUsed: string[]
 * }>}
 */
async function findRelevant(query, opts = {}) {
    const {
        topChunks = 4,
        topQAs = 3,
        chunkFilter,
    } = opts;

    const queryVec = await embedWithCache(query);
    if (!Array.isArray(queryVec) || queryVec.length === 0) {
        return { query, chunks: [], qaPairs: [], methodsUsed: [] };
    }

    // Run all four retrieval passes in parallel
    const [chunkVec, chunkBM25, qaVec, qaBM25] = await Promise.all([
        safeAggregate(
            DocumentChunk,
            buildVectorPipeline({
                indexName: VECTOR_INDEX_CHUNK,
                queryVector: queryVec,
                limit: VECTOR_TOP_K,
                filter: chunkFilter,
            }),
            'DocumentChunk vector'
        ),
        safeAggregate(
            DocumentChunk,
            buildBM25Pipeline({
                indexName: BM25_INDEX_CHUNK,
                query,
                fields: ['content', 'section', 'tableMetadata.tableName'],
                limit: BM25_TOP_K,
            }),
            'DocumentChunk BM25'
        ),
        safeAggregate(
            QAPair,
            buildVectorPipeline({
                indexName: VECTOR_INDEX_QA,
                queryVector: queryVec,
                limit: VECTOR_TOP_K,
            }),
            'QAPair vector'
        ),
        safeAggregate(
            QAPair,
            buildBM25Pipeline({
                indexName: BM25_INDEX_QA,
                query,
                fields: ['question', 'answer'],
                limit: BM25_TOP_K,
            }),
            'QAPair BM25'
        ),
    ]);

    const methodsUsed = [];
    if (chunkVec.length || qaVec.length) methodsUsed.push('vector');
    if (chunkBM25.length || qaBM25.length) methodsUsed.push('bm25');

    // If BOTH index types are missing, fall back to in-memory cosine so
    // dev clusters without the Atlas indexes still get *some* ranking.
    if (methodsUsed.length === 0) {
        console.warn('[hybridSearch] No Atlas indexes detected — falling back to in-memory cosine.');
        return inMemoryCosineFallback(queryVec, topChunks, topQAs, chunkFilter);
    }

    // Fuse per collection (we keep the two collections separate so callers
    // can show their results in different sections of the UI).
    const fusedChunks = fuseWithRRF(
        [
            { label: 'vector', items: chunkVec },
            { label: 'bm25',   items: chunkBM25 },
        ],
        { topN: topChunks }
    );
    const fusedQAs = fuseWithRRF(
        [
            { label: 'vector', items: qaVec },
            { label: 'bm25',   items: qaBM25 },
        ],
        { topN: topQAs }
    );

    return {
        query,
        chunks: fusedChunks,
        qaPairs: fusedQAs,
        methodsUsed,
    };
}

/**
 * Diagnostic helper — returns each retrieval method's raw output side-by-side
 * for A/B inspection. Used by `/api/search/diagnose`.
 */
async function diagnose(query, opts = {}) {
    const queryVec = await embedWithCache(query);
    if (!Array.isArray(queryVec) || queryVec.length === 0) {
        return { query, vector: { chunks: [], qaPairs: [] }, bm25: { chunks: [], qaPairs: [] }, fused: { chunks: [], qaPairs: [] } };
    }

    const [chunkVec, chunkBM25, qaVec, qaBM25] = await Promise.all([
        safeAggregate(DocumentChunk, buildVectorPipeline({ indexName: VECTOR_INDEX_CHUNK, queryVector: queryVec, limit: opts.limit || 10 }), 'DocumentChunk vector'),
        safeAggregate(DocumentChunk, buildBM25Pipeline({ indexName: BM25_INDEX_CHUNK, query, fields: ['content', 'section'], limit: opts.limit || 10 }), 'DocumentChunk BM25'),
        safeAggregate(QAPair,        buildVectorPipeline({ indexName: VECTOR_INDEX_QA, queryVector: queryVec, limit: opts.limit || 10 }), 'QAPair vector'),
        safeAggregate(QAPair,        buildBM25Pipeline({ indexName: BM25_INDEX_QA, query, fields: ['question', 'answer'], limit: opts.limit || 10 }), 'QAPair BM25'),
    ]);

    const fusedChunks = fuseWithRRF(
        [
            { label: 'vector', items: chunkVec },
            { label: 'bm25',   items: chunkBM25 },
        ],
        { topN: opts.limit || 10 }
    );
    const fusedQAs = fuseWithRRF(
        [
            { label: 'vector', items: qaVec },
            { label: 'bm25',   items: qaBM25 },
        ],
        { topN: opts.limit || 10 }
    );

    return {
        query,
        vector: { chunks: chunkVec, qaPairs: qaVec },
        bm25:   { chunks: chunkBM25, qaPairs: qaBM25 },
        fused:  { chunks: fusedChunks, qaPairs: fusedQAs },
    };
}

/* ─── In-memory fallback (legacy path, kept for dev bootstrap) ────────── */

async function inMemoryCosineFallback(queryVec, topChunks, topQAs, chunkFilter) {
    const [allChunks, allQAs] = await Promise.all([
        DocumentChunk.find(chunkFilter || {}).lean(),
        QAPair.find({}, { question: 1, answer: 1, embedding: 1 }).lean(),
    ]);

    const scoreList = (items, embeddingKey) =>
        items
            .filter((it) => Array.isArray(it[embeddingKey]) && it[embeddingKey].length > 0)
            .map((it) => ({
                doc: it,
                score: cosineSimilarity(queryVec, it[embeddingKey]),
                sources: { vector: 1 },
            }))
            .sort((a, b) => b.score - a.score);

    return {
        chunks: scoreList(allChunks, 'embedding').slice(0, topChunks),
        qaPairs: scoreList(allQAs, 'embedding').slice(0, topQAs),
        methodsUsed: ['fallback_cosine'],
    };
}

module.exports = { findRelevant, diagnose, fuseWithRRF, RRF_K };
