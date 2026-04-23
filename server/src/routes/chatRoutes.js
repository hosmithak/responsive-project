const express = require('express');
const DocumentChunk = require('../models/DocumentChunk');
const { generateEmbedding } = require('../services/embeddingService');
const { generateChatResponse } = require('../services/chatServices');
const { cosineSimilarity } = require('../utils/cosineSimilarity');
const { callGroqWithRetry, safeParseJSON, GROQ_TEXT_MODEL } = require('../services/groqVisionService');

const router = express.Router();

function renderChunkForContext(r) {
    const typeLabel = r.type === "table" ? "TABLE DATA" : r.type === "image" ? "IMAGE DESCRIPTION" : "TEXT";

    if (r.type === "table" && r.tableMetadata && r.tableMetadata.headers && r.tableMetadata.headers.length > 0) {
        const { tableName, headers, totalRows, chunkRowStart, chunkRowEnd } = r.tableMetadata;
        const rowRange = (chunkRowStart && chunkRowEnd) ? ` | Rows ${chunkRowStart}–${chunkRowEnd} of ${totalRows || "?"}` : "";
        const hasStructured = r.content && r.content.startsWith("Table:");
        const body = hasStructured ? r.content : [
            `Table: ${tableName || "Unknown"}`,
            "",
            "Columns:",
            headers.join(" | "),
            "",
            "Records:",
            ...(r.content || "").split("\n").filter(l => l.trim().length > 0),
        ].join("\n");
        return `[${typeLabel}]${rowRange}\n${body}`;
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
        const isDup = unique.some(
            (u) => u.type !== "table" && contentOverlap(u.content, chunk.content) >= threshold
        );
        if (!isDup) unique.push(chunk);
    }
    return unique;
}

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
                    content: `You generate search query alternatives. Return ONLY a JSON array of 2 phrasings: ["phrase1", "phrase2"].`,
                },
                { role: "user", content: `Question: "${question}"` },
            ],
            temperature: 0.4,
            max_tokens: 150,
        });
        if (!response) return [question];
        const data = await response.json();
        const parsed = safeParseJSON(data.choices?.[0]?.message?.content || "[]");
        return Array.isArray(parsed) ? [question, ...parsed.slice(0, 2)] : [question];
    } catch (_) { return [question]; }
}

router.post("/chat", async (req, res) => {
    try {
        const { question } = req.body;
        if (!question) return res.status(400).json({ message: "Question is required" });

        const [queryVariants, allDocs] = await Promise.all([
            expandQuery(question),
            DocumentChunk.find({}, { content: 1, filename: 1, section: 1, embedding: 1, type: 1, tableMetadata: 1 }),
        ]);

        if (!allDocs.length) return res.json({ answer: "No documents uploaded yet." });

        const keywords = extractKeywords(question);
        const allQueryEmbeddings = await Promise.all(queryVariants.map((q) => generateEmbedding(q)));

        const scored = allDocs.map((doc) => {
            const similarities = allQueryEmbeddings.map((emb) => cosineSimilarity(emb, doc.embedding));
            const baseSimilarity = Math.max(...similarities);

            const sectionLower = (doc.section || "").toLowerCase();
            const sectionBoost = keywords.some((kw) => sectionLower.includes(kw)) ? 0.08 : 0;

            const contentLower = (doc.content || "").toLowerCase();
            const keywordHits = keywords.filter((kw) => contentLower.includes(kw)).length;
            const headerHits = (doc.type === "table" && doc.tableMetadata?.headers) ?
                keywords.filter((kw) => doc.tableMetadata.headers.some((h) => h.toLowerCase().includes(kw))).length : 0;

            const keywordBoost = Math.min((keywordHits + headerHits) * (doc.type === "table" ? 0.07 : 0.04), 0.25);

            return {
                ...doc._doc,
                score: baseSimilarity + sectionBoost + keywordBoost,
            };
        });

        const TEXT_THRESHOLD = 0.35;
        const TABLE_THRESHOLD = 0.20;
        let topResults = scored
            .sort((a, b) => b.score - a.score)
            .filter((r) => r.score >= (r.type === "table" ? TABLE_THRESHOLD : TEXT_THRESHOLD));

        if (topResults.length === 0 && keywords.length > 0) {
            topResults = scored
                .filter((r) => keywords.some((kw) => (r.content || "").toLowerCase().includes(kw)))
                .sort((a, b) => b.score - a.score)
                .slice(0, 8);
        }

        if (topResults.length === 0) return res.json({ answer: "No relevant information found." });

        topResults = deduplicateByContent(topResults, 0.60).slice(0, 15);

        const fileNames = [...new Set(topResults.map(r => r.filename))].filter(f => f && f !== "undefined");
        const multiDoc = fileNames.length > 1;

        let context = topResults.map((r) => renderChunkForContext(r)).join("\n\n---\n\n");
        if (multiDoc) {
            context = fileNames.map((fname, idx) => {
                const chunks = topResults.filter(r => r.filename === fname);
                return `=== DOCUMENT ${idx + 1}: ${fname} ===\n` + chunks.map(renderChunkForContext).join("\n\n");
            }).join("\n\n");
        }

        const answer = await generateChatResponse(context, question, multiDoc);

        res.json({
            answer,
            sources: fileNames,
            sections: [...new Set(topResults.map((r) => r.section))],
            multiDoc,
            fromCache: false,
        });
    } catch (error) {
        console.error("Chat Error:", error);
        res.status(500).json({ message: "Chat failed" });
    }
});

module.exports = router;
