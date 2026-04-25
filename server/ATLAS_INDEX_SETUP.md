# Atlas Search & Vector Search — Index Setup

The hybrid retriever (`server/src/services/hybridSearchService.js`) needs **four
indexes** on your MongoDB Atlas cluster — two vector (semantic) indexes and two
text/BM25 (lexical) indexes. Without these, retrieval falls back to the legacy
in-memory cosine pass which is fine for dev but doesn't scale.

> **Cluster requirement**
> `$vectorSearch` requires Atlas **M10** or higher, **OR** the free Atlas
> Vector Search preview enabled on shared tiers (M0/M2/M5).
> `$search` (BM25) is available on **all** Atlas tiers, including the free M0.

Apply each definition once in the Atlas UI:
**Atlas → Database → Browse Collections → Search → Create Search Index**.

Index names below match the defaults used by the code; if you want different
names, override via env vars:
```
ATLAS_VECTOR_INDEX_CHUNK
ATLAS_VECTOR_INDEX_QA
ATLAS_BM25_INDEX_CHUNK
ATLAS_BM25_INDEX_QA
```

---

## 1. `documentchunks_vector_index` — DocumentChunk semantic index

**Database:** `responsive_project`
**Collection:** `documentchunks`
**Index type:** Atlas Vector Search

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 3072,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "parserType" },
    { "type": "filter", "path": "filename" }
  ]
}
```

---

## 2. `qapairs_vector_index` — QAPair semantic index

**Database:** `responsive_project`
**Collection:** `qapairs`
**Index type:** Atlas Vector Search

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 3072,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "category" },
    { "type": "filter", "path": "createdBy" }
  ]
}
```

---

## 3. `documentchunks_text_index` — DocumentChunk BM25 index

**Database:** `responsive_project`
**Collection:** `documentchunks`
**Index type:** Atlas Search (default editor → JSON editor)

```json
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "content": { "type": "string", "analyzer": "lucene.standard" },
      "section": { "type": "string", "analyzer": "lucene.standard" },
      "tableMetadata": {
        "type": "document",
        "fields": {
          "tableName": { "type": "string", "analyzer": "lucene.standard" }
        }
      }
    }
  }
}
```

---

## 4. `qapairs_text_index` — QAPair BM25 index

**Database:** `responsive_project`
**Collection:** `qapairs`
**Index type:** Atlas Search

```json
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "question": { "type": "string", "analyzer": "lucene.standard" },
      "answer":   { "type": "string", "analyzer": "lucene.standard" }
    }
  }
}
```

---

## Verifying it works

After applying all four indexes (Atlas reports build progress; expect
1–3 minutes for a fresh cluster), call the diagnostic endpoint:

```
GET http://localhost:5000/api/match/diagnose?q=data+encryption&limit=3
```

You should see three populated buckets in the response:
- `vector.chunks`  — semantic-only ranking
- `bm25.chunks`    — lexical-only ranking
- `fused.chunks`   — final RRF ranking the LLM actually consumes

If `vector.chunks` is empty but `bm25.chunks` is populated, the vector index
hasn't finished building (or the cluster doesn't support `$vectorSearch`). The
hybrid path still works with whichever index IS available — it just degrades
gracefully to the single available pass.

## Why these specific choices?

- **`numDimensions: 3072`** matches OpenAI `text-embedding-3-large`. If you
  ever swap to `text-embedding-3-small`, change this to `1536`.
- **`similarity: cosine`** is the right metric for OpenAI embeddings (they're
  L2-normalised at the model level).
- **BM25** uses Lucene's standard analyzer which lowercases + splits on
  whitespace + removes basic punctuation. For most RFP content that's the
  right default; we can swap in `lucene.english` later if stemming proves
  helpful.
- **RRF (k=60)** is non-tunable on purpose — it's the canonical value from
  the Cormack/Clarke/Buettcher 2009 paper and what Microsoft / Elastic
  ship in production. Swap for weighted score fusion only when you have
  labelled data to learn weights from.
