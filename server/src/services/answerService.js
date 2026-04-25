/**
 * answerService.js
 * -----------------------------------------------------------------------------
 * Generates answers for project questions using a hybrid retrieval pipeline:
 *
 *   1. Vector search  (semantic, $vectorSearch on the embedding field)
 *   2. BM25 search    (lexical, $search on the text fields)
 *   3. Reciprocal Rank Fusion to merge the two rankings
 *   4. The top-N fused chunks become the LLM context for `gpt-4o-mini`.
 *
 * High-similarity QA-library hits short-circuit the LLM call (cheaper, no
 * hallucination risk) — same behaviour as before, just with proper indexed
 * search instead of an in-memory cosine scan.
 */

const QAPair = require('../models/QAPair');
const { generateEmbedding } = require('./embeddingService');
const { generateChatResponse } = require('./chatServices');
const { cacheGet, cachePut } = require('./lfuCache');
const { findRelevant } = require('./hybridSearchService');

// QA-library short-circuit threshold. We compute a "normalised" RRF score for
// the top fused QA hit and short-circuit when it ranked #1 in BOTH passes.
// This is heuristic but conservative — QA library has manually-curated
// answers, so when both retrieval methods agree it's the best match, we use
// it verbatim.
const QA_TWO_LIST_AGREEMENT = 2;

async function getAnswer(question, userId = '600000000000000000000001', parserType = 'both', opts = {}) {
    try {
        if (!question || typeof question !== 'string' || !question.trim()) {
            return { answer: 'No question supplied.', confidence: 0, source: 'none' };
        }

        const cached = cacheGet(question);
        if (cached?.answer) return { ...cached, fromCache: true };

        const contentTypes = Array.isArray(opts.contentTypes) && opts.contentTypes.length > 0
            ? opts.contentTypes
            : ['qa_pairs', 'documents'];
        const useQA = contentTypes.includes('qa_pairs');
        const useDocs = contentTypes.includes('documents');
        if (!useQA && !useDocs) {
            return { answer: 'No content sources selected.', confidence: 0, source: 'none' };
        }

        // Translate the legacy `parserType` filter into a chunk filter
        let chunkFilter = null;
        if (parserType === 'default') chunkFilter = { parserType: { $in: ['default', null] } };
        else if (parserType === 'docling') chunkFilter = { parserType: 'docling' };

        const { chunks, qaPairs, methodsUsed } = await findRelevant(question, {
            topChunks: useDocs ? 4 : 0,
            topQAs:    useQA ? 3 : 0,
            chunkFilter,
        });

        // ── Step 1: QA library short-circuit ─────────────────────────────
        if (useQA && qaPairs.length > 0) {
            const top = qaPairs[0];
            // Treat as a confident QA hit when the same doc tops both lists.
            const sourcesAgreed = Object.keys(top.sources || {}).length >= QA_TWO_LIST_AGREEMENT;
            if (sourcesAgreed) {
                const result = {
                    answer: top.doc.answer,
                    confidence: top.score,
                    source: 'qa_pair',
                    matchType: 'strong',
                    references: ['Q&A library'],
                    topChunkPreview: (top.doc.question || '').slice(0, 150) + '…',
                };
                cachePut(question, result.answer, result.references, false);
                return result;
            }
        }

        // ── Step 2: LLM answer over the fused document chunks ────────────
        if (!useDocs || chunks.length === 0) {
            return {
                answer: 'No relevant data found',
                source: 'none',
                confidence: 0,
                methodsUsed,
            };
        }

        const context = chunks.map(({ doc }) => renderChunkForContext(doc)).join('\n\n---\n\n');
        const fileNames = [...new Set(chunks.map(({ doc }) => doc.filename).filter(Boolean))];

        console.log('[getAnswer] hybrid retrieval:', {
            query: question.slice(0, 80),
            methodsUsed,
            chunks: chunks.map(({ doc, score, sources }) => ({
                preview: (doc.content || '').slice(0, 60) + '…',
                rrf: score.toFixed(4),
                sources,
            })),
        });

        const aiAnswer = await generateChatResponse(context, question, fileNames.length > 1);

        // Auto-save successful answers to the Q&A library so future queries
        // short-circuit on the cheaper QA pass.
        if (
            aiAnswer &&
            aiAnswer.length > 20 &&
            !aiAnswer.toLowerCase().includes('not found') &&
            !aiAnswer.startsWith('⚠️')
        ) {
            try {
                const normalizedQ = question.trim().toLowerCase().replace(/\s+/g, ' ');
                const isDuplicate = await QAPair.exists({
                    $expr: {
                        $eq: [
                            { $regexMatch: { input: { $toLower: '$question' }, regex: `^${escapeRegex(normalizedQ)}$` } },
                            true,
                        ],
                    },
                });
                if (!isDuplicate) {
                    const embedding = await generateEmbedding(`${question} ${aiAnswer}`);
                    if (embedding && embedding.length > 0) {
                        await QAPair.create({
                            question: question.trim(),
                            answer: aiAnswer,
                            category: 'Learned',
                            tags: fileNames,
                            embedding,
                            createdBy: userId,
                        });
                        console.log(`🤖 [Auto-Save] Learned new Q&A pair: "${question.trim().slice(0, 60)}…"`);
                    }
                }
            } catch (err) {
                console.error('[Auto-Save] Error:', err.message);
            }
        }

        const result = {
            answer: aiAnswer,
            confidence: chunks[0]?.score || 0,
            source: 'document',
            matchType: 'fallback',
            references: fileNames,
            topChunkPreview: (chunks[0]?.doc?.content || '').slice(0, 150) + '…',
            methodsUsed,
        };
        cachePut(question, result.answer, fileNames, fileNames.length > 1);
        return result;
    } catch (error) {
        console.error('getAnswer Error:', error);
        return { answer: 'An error occurred.', confidence: 0, source: 'error' };
    }
}

/* ─── helpers ─────────────────────────────────────────────────────────── */

function renderChunkForContext(r) {
    const typeLabel =
        r.type === 'table' ? 'TABLE DATA' :
        r.type === 'image' ? 'IMAGE DESCRIPTION' :
                             'TEXT';

    if (r.type === 'table' && r.tableMetadata && r.tableMetadata.headers) {
        const { tableName, headers, totalRows, chunkRowStart, chunkRowEnd } = r.tableMetadata;
        const rowRange = (chunkRowStart && chunkRowEnd)
            ? ` | Rows ${chunkRowStart}–${chunkRowEnd} of ${totalRows || '?'}`
            : '';
        return `[${typeLabel}]${rowRange}\nTable: ${tableName}\nColumns: ${headers.join(' | ')}\nRecords:\n${r.content}`;
    }
    return `[${typeLabel}] Section: ${r.section || 'General'} | File: ${r.filename || ''}\n${r.content}`;
}

function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { getAnswer };
