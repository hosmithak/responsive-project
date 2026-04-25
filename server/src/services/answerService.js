const QAPair = require('../models/QAPair');
const DocumentChunk = require('../models/DocumentChunk');
const { generateEmbedding } = require('./embeddingService');
const { cosineSimilarity } = require('./matchingService');
const { generateChatResponse } = require('./chatServices');
const { cacheGet, cachePut } = require('./lfuCache');
const { callGroqWithRetry, safeParseJSON, GROQ_TEXT_MODEL } = require('./groqVisionService');

const STOP_WORDS = new Set([
  "what", "is", "are", "the", "a", "an", "of", "in", "on", "at", "to", "for",
  "how", "many", "does", "do", "when", "where", "which", "who", "why", "was",
  "were", "will", "can", "could", "should", "would", "tell", "me", "about",
  "give", "list", "explain", "describe", "find", "show", "please", "and", "or",
  "but", "not", "all", "every", "each", "its", "it", "this", "that", "with",
  "from", "by", "has", "have", "had",
]);

function extractKeywords(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

async function expandQuery(question) {
  try {
    const response = await callGroqWithRetry({
      model: GROQ_TEXT_MODEL,
      messages: [
        {
          role: "system",
          content: "Return ONLY a JSON array of 2 alternative phrasings for this question. No markdown."
        },
        { role: "user", content: `Question: "${question}"` },
      ],
      temperature: 0.4,
      max_tokens: 150,
    });
    if (!response) return [question];
    const data = await response.json();
    const raw = (data.choices?.[0]?.message?.content || "[]").trim();
    const parsed = safeParseJSON(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return [question, ...parsed.slice(0, 2)];
    }
  } catch (_) {}
  return [question];
}

function renderChunkForContext(r) {
  const typeLabel = r.type === "table" ? "TABLE DATA" : r.type === "image" ? "IMAGE DESCRIPTION" : "TEXT";
  if (r.type === "table" && r.tableMetadata && r.tableMetadata.headers) {
    const { tableName, headers, totalRows, chunkRowStart, chunkRowEnd } = r.tableMetadata;
    const rowRange = (chunkRowStart && chunkRowEnd) ? ` | Rows ${chunkRowStart}–${chunkRowEnd} of ${totalRows || "?"}` : "";
    return `[${typeLabel}]${rowRange}\nTable: ${tableName}\nColumns: ${headers.join(" | ")}\nRecords:\n${r.content}`;
  }
  return `[${typeLabel}] Section: ${r.section} | File: ${r.filename}\n${r.content}`;
}

function contentOverlap(a, b) {
  const wordsA = new Set(a.toLowerCase().split(/\s+/));
  const wordsB = new Set(b.toLowerCase().split(/\s+/));
  let common = 0;
  for (const w of wordsA) if (wordsB.has(w)) common++;
  const smaller = Math.min(wordsA.size, wordsB.size);
  return smaller === 0 ? 0 : common / smaller;
}

function deduplicateByContent(chunks, threshold = 0.60) {
  const unique = [];
  for (const chunk of chunks) {
    if (chunk.type === "table") {
      unique.push(chunk);
      continue;
    }
    const isDup = unique.some((u) => u.type !== "table" && contentOverlap(u.content, chunk.content) >= threshold);
    if (!isDup) unique.push(chunk);
  }
  return unique;
}

/**
 * Unified answer service with Strict Similarity-Based Retrieval.
 */
async function getAnswer(question, userId = "600000000000000000000001", parserType = "both") {
    try {
        const cached = cacheGet(question);
        if (cached) return { ...cached, fromCache: true };

        // Step 1: Generate embedding for question
        const queryEmbedding = await generateEmbedding(question);
        if (!queryEmbedding || queryEmbedding.length === 0) {
            throw new Error("Failed to generate query embedding");
        }

        // Step 2: Query DocumentChunks (filtered by parserType)
        let chunkFilter = {};
        if (parserType === 'default') {
            chunkFilter = { parserType: { $in: ['default', null] } };
        } else if (parserType === 'docling') {
            chunkFilter = { parserType: 'docling' };
        }
        // 'both' = no filter (search everything)

        const allChunks = await DocumentChunk.find(chunkFilter);
        
        // Step 3: Compute cosine similarity and Sort DESC
        const scoredChunks = allChunks.map(chunk => {
            const similarity = cosineSimilarity(queryEmbedding, chunk.embedding);
            return { chunk, score: similarity };
        }).sort((a, b) => b.score - a.score);

        // Step 4: Select TOP 10 chunks
        const top10 = scoredChunks.slice(0, 10);

        // Debug Output as requested
        const debugInfo = {
            question,
            totalChunks: allChunks.length,
            topChunks: top10.map(r => ({
                contentPreview: r.chunk.content.slice(0, 100) + "...",
                similarityScore: r.score.toFixed(4)
            }))
        };
        console.log("🔍 [RAG DEBUG]:", JSON.stringify(debugInfo, null, 2));

        // Part 5: Fallback Check (similarity < 0.4)
        if (top10.length === 0 || top10[0].score < 0.4) {
            console.log(`⚠️ [Fallback] Top similarity ${top10[0]?.score?.toFixed(4) || 0} below 0.4 threshold.`);
            return {
                answer: "No relevant data found",
                source: "none",
                confidence: top10[0]?.score || 0
            };
        }

        // Part 3: Context Building (Top 1 primary, up to Top 3 for context)
        const top3 = top10.slice(0, 3);
        const context = top3.map(r => renderChunkForContext(r.chunk)).join('\n\n---\n\n');
        const fileNames = [...new Set(top3.map(r => r.chunk.filename))];

        // Part 4: LLM Answer Generation
        const aiAnswer = await generateChatResponse(context, question, fileNames.length > 1);

        // Auto-save successful answers to Q&A library
        if (aiAnswer && aiAnswer.length > 20 && !aiAnswer.toLowerCase().includes("not found")) {
            try {
                const normalizedQ = question.trim().toLowerCase().replace(/\s+/g, ' ');
                const allQAs = await QAPair.find({}, { question: 1 });
                const isDuplicate = allQAs.some(qa => 
                    qa.question.toLowerCase().replace(/\s+/g, ' ') === normalizedQ
                );

                if (!isDuplicate) {
                    const embedding = await generateEmbedding(`${question} ${aiAnswer}`);
                    if (embedding && embedding.length > 0) {
                        await QAPair.create({
                            question: question.trim(),
                            answer: aiAnswer,
                            category: "Learned",
                            tags: fileNames,
                            embedding,
                            createdBy: userId
                        });
                        console.log(`🤖 [Auto-Save] Learned new Q&A pair: "${question.trim()}"`);
                    }
                }
            } catch (err) {
                console.error("[Auto-Save] Error:", err);
            }
        }

        const result = {
            answer: aiAnswer,
            confidence: top10[0].score,
            source: "document",
            matchType: top10[0].score >= 0.7 ? "strong" : "fallback",
            references: fileNames,
            topChunkPreview: top10[0].chunk.content.slice(0, 150) + "..."
        };

        cachePut(question, result.answer, fileNames, fileNames.length > 1);
        return result;

    } catch (error) {
        console.error('getAnswer Error:', error);
        return { answer: "An error occurred.", confidence: 0, source: "error" };
    }
}

module.exports = { getAnswer };
