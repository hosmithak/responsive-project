/**
 * sheetClassifierService.js
 * -----------------------------------------------------------------------------
 * Smart classifier for unstructured Excel / CSV uploads.
 *
 * Public API:
 *   analyzeWorkbook(filePath, { stage = 'full' })  →  Promise<AnalysisResult>
 *
 * The classifier runs a deterministic heuristic pass first (fast, free, offline)
 * and OPTIONALLY refines low-confidence sheets / unknown column headers using
 * the existing Groq LLM helper (`callGroqWithRetry`) — but only when:
 *   • stage === 'full'
 *   • GROQ_API_KEY is configured
 *   • the heuristic pass produced overallConfidence < LLM_THRESHOLD or
 *     a column header was unrecognised
 *
 * Any LLM failure is swallowed; the heuristic result is always returned so the
 * UI can render even when the model is unavailable.
 *
 * Roles used everywhere in this file & emitted to the client:
 *   H = Header (column heading row)
 *   S = Section (groups questions)
 *   Q = Question
 *   A = Answer / Response cell column
 *   D = Description / metadata / notes
 *   I = Ignored (empty or pure decoration)
 *
 * Column "kinds" (semantic role of an entire column):
 *   index | section | question | answer | description | unknown
 */

const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const {
    callGroqWithRetry,
    safeParseJSON,
    GROQ_TEXT_MODEL,
} = require('./groqVisionService');

const LLM_THRESHOLD = 0.5; // overallConfidence below which we ask the LLM

// ────────────────────────────── helpers ──────────────────────────────

const colLetter = (idx) => {
    let s = '';
    let n = idx;
    while (n >= 0) {
        s = String.fromCharCode((n % 26) + 65) + s;
        n = Math.floor(n / 26) - 1;
    }
    return s;
};

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

const wordCount = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;

const QUESTION_KEYWORDS = [
    'what', 'how', 'why', 'when', 'where', 'which', 'who',
    'do', 'does', 'is', 'are', 'can', 'could', 'should', 'would',
    'describe', 'explain', 'provide', 'list', 'detail', 'specify',
    'identify', 'outline', 'state', 'confirm',
];

const SECTION_KEYWORDS = [
    'section', 'category', 'area', 'topic', 'domain', 'module', 'chapter',
];

const COLUMN_HEADER_PATTERNS = [
    { kind: 'index',       re: /^(s\.?\s*no\.?|sl\.?\s*no\.?|sr\.?\s*no\.?|seq|index|#|number)$/i },
    { kind: 'section',     re: /^(area|section|category|topic|domain|module|theme|group)$/i },
    { kind: 'question',    re: /^(question|specification|requirement|item|description|consideration|control|criteria|requirement\s*description)$/i },
    { kind: 'question',    re: /(can\s+be\s+considered|requirement|question|specification)/i },
    { kind: 'answer',      re: /^(response|answer|reply|comment|remarks?|status|compliance)$/i },
    { kind: 'description', re: /^(notes?|details?|description|instructions?|guidance)$/i },
];

function detectColumnKind(header) {
    if (!header) return 'unknown';
    const h = String(header).trim();
    for (const p of COLUMN_HEADER_PATTERNS) if (p.re.test(h)) return p.kind;
    return 'unknown';
}

const KIND_TO_ROLE = {
    index: null,
    section: 'S',
    question: 'Q',
    answer: 'A',
    description: 'D',
    unknown: null,
};

// ────────────────────────────── core ──────────────────────────────

/**
 * Read every sheet of a workbook into a uniform 2D structure.
 * Each row is the array of raw cell values (length = max sheet width).
 */
function loadWorkbook(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    let fileType = 'XLSX';
    if (ext === '.csv') fileType = 'CSV';
    else if (ext === '.xls') fileType = 'XLS';

    const workbook = xlsx.readFile(filePath, { cellDates: false, raw: true });

    const sheets = workbook.SheetNames.map((name, index) => {
        const ws = workbook.Sheets[name];
        const aoa = xlsx.utils.sheet_to_json(ws, {
            header: 1,
            blankrows: true,
            defval: '',
            raw: true,
        });
        // Determine width = longest row
        const width = aoa.reduce((m, r) => Math.max(m, r.length), 0);
        const rows = aoa.map((r) => {
            const padded = r.slice();
            while (padded.length < width) padded.push('');
            return padded.map((c) => (c === null || c === undefined ? '' : c));
        });
        return { name, index, rows, width };
    });

    return { fileType, sheets };
}

/**
 * Detect which row (0-based) inside the first ~6 rows is the most likely
 * header row. Strategy: row whose cells are mostly short, distinct, capitalised
 * strings; ties broken by earliest row.
 */
function detectHeaderRow(rows) {
    const limit = Math.min(rows.length, 6);
    let best = { idx: -1, score: -1 };

    for (let i = 0; i < limit; i++) {
        const row = rows[i];
        const cells = row.filter((c) => !isBlank(c)).map(String);
        if (cells.length < 2) continue;

        let score = 0;
        const seen = new Set();
        for (const c of cells) {
            const v = c.trim();
            if (seen.has(v.toLowerCase())) continue;
            seen.add(v.toLowerCase());
            // short
            if (wordCount(v) <= 6) score += 1;
            // not a sentence
            if (!/[.?!]$/.test(v)) score += 0.5;
            // matches a known column-header pattern
            if (detectColumnKind(v) !== 'unknown') score += 2;
            // capitalised first letter
            if (/^[A-Z]/.test(v)) score += 0.25;
        }
        // prefer rows with more populated cells (denser header)
        score += cells.length * 0.1;

        if (score > best.score) best = { idx: i, score };
    }
    return best.idx;
}

/**
 * Classify every column based on its header text + a sample of its cells.
 */
function classifyColumns(rows, headerRowIdx, width) {
    const headerRow = headerRowIdx >= 0 ? rows[headerRowIdx] : [];
    const columns = [];

    for (let c = 0; c < width; c++) {
        const headerText = isBlank(headerRow[c]) ? '' : String(headerRow[c]).trim();
        let kind = detectColumnKind(headerText);
        let confidence = kind === 'unknown' ? 0.3 : 0.8;

        // If header gave nothing, infer from cell stats
        if (kind === 'unknown') {
            const sample = [];
            for (let r = headerRowIdx + 1; r < rows.length && sample.length < 30; r++) {
                const v = rows[r][c];
                if (!isBlank(v)) sample.push(String(v));
            }
            if (sample.length === 0) {
                kind = 'unknown';
                confidence = 0.1;
            } else {
                const avgWords = sample.reduce((s, x) => s + wordCount(x), 0) / sample.length;
                const numericRatio =
                    sample.filter((s) => /^\d+(\.\d+)?$/.test(s.trim())).length / sample.length;

                if (numericRatio > 0.7 && avgWords <= 2) {
                    kind = 'index';
                    confidence = 0.55;
                } else if (avgWords >= 8) {
                    kind = 'question';
                    confidence = 0.45;
                } else if (avgWords >= 2 && avgWords < 8) {
                    kind = 'section';
                    confidence = 0.4;
                } else {
                    kind = 'unknown';
                    confidence = 0.2;
                }
            }
        }

        columns.push({
            index: c,
            letter: colLetter(c),
            header: headerText,
            kind,
            role: KIND_TO_ROLE[kind] || null,
            confidence: Number(confidence.toFixed(2)),
        });
    }

    return columns;
}

/**
 * Classify a single data row using the column metadata as anchors.
 *
 *   • Row entirely blank          → I (ignored)
 *   • Only a single non-blank cell that lives in a "question" column AND
 *     other Q/A columns blank    → S (section title)
 *   • Index column populated AND
 *     section column has long(ish) text AND
 *     question column populated  → S (section header) + the same row also
 *                                   carries first sub-question if present
 *   • Question column populated   → Q
 *   • Description column          → D
 *   • else                        → I
 */
function classifyRow(row, columns) {
    const nonBlank = row.map((v, i) => ({ v, i })).filter((x) => !isBlank(x.v));
    if (nonBlank.length === 0) return { role: 'I', confidence: 1, weight: 0 };

    const indexCols    = columns.filter((c) => c.kind === 'index').map((c) => c.index);
    const sectionCols  = columns.filter((c) => c.kind === 'section').map((c) => c.index);
    const questionCols = columns.filter((c) => c.kind === 'question').map((c) => c.index);
    const descCols     = columns.filter((c) => c.kind === 'description').map((c) => c.index);

    const has = (idxArr) => idxArr.some((i) => !isBlank(row[i]));
    const allText = nonBlank.map((x) => String(x.v).trim()).join(' ').trim();

    // Heuristic: starts with description prefix
    if (/^(note|description|instruction|guidance)\s*[:\-]/i.test(allText)) {
        return { role: 'D', confidence: 0.85, weight: 1 };
    }

    const sectionPopulated  = has(sectionCols);
    const questionPopulated = has(questionCols);
    const indexPopulated    = has(indexCols);

    // Section row: index + section but NO question text
    if (indexPopulated && sectionPopulated && !questionPopulated) {
        return { role: 'S', confidence: 0.85, weight: 1 };
    }
    // Section row: section populated AND no question
    if (sectionPopulated && !questionPopulated && nonBlank.length <= 2) {
        return { role: 'S', confidence: 0.75, weight: 1 };
    }

    // Description column populated alone
    if (has(descCols) && !questionPopulated) {
        return { role: 'D', confidence: 0.75, weight: 1 };
    }

    if (questionPopulated) {
        // Decide if this is a section + first sub-Q row OR a plain Q
        const qText = String(row[questionCols[0]]).trim();
        const looksLikeQuestion =
            /[?]$/.test(qText) ||
            QUESTION_KEYWORDS.includes(qText.split(/\s+/)[0]?.toLowerCase()) ||
            wordCount(qText) >= 4;

        if (looksLikeQuestion) {
            // If both section and question populated AND index populated → row introduces a
            // new section but ALSO carries the section's own description as a Q. We mark Q,
            // and a second pass will create the section from the section column.
            return { role: 'Q', confidence: 0.7, weight: 1 };
        }
        return { role: 'D', confidence: 0.5, weight: 1 };
    }

    // Fallback for sheets WITHOUT recognised columns: a single populated cell.
    // Short heading-like text → S, longer sentence-like text → Q.
    if (nonBlank.length === 1 && questionCols.length === 0 && sectionCols.length === 0) {
        const txt = String(nonBlank[0].v).trim();
        const words = wordCount(txt);
        if (words >= 6) return { role: 'Q', confidence: 0.5, weight: 1 };
        if (words <= 8 && !/[?]$/.test(txt) && !/\.$/.test(txt)) {
            return { role: 'S', confidence: 0.55, weight: 1 };
        }
    }

    return { role: 'I', confidence: 0.4, weight: 1 };
}

/**
 * Walk classified rows and resolve each row's parent section.
 */
function attachSections(rows, columns) {
    const sectionCols = columns.filter((c) => c.kind === 'section').map((c) => c.index);
    const indexCols   = columns.filter((c) => c.kind === 'index').map((c) => c.index);
    const questionCols = columns.filter((c) => c.kind === 'question').map((c) => c.index);

    const sections = [];
    let currentSection = null;
    let lastSectionName = '';

    for (const r of rows) {
        if (r.role === 'H' || r.role === 'I') continue;

        // A row that ALSO carries a section name (any time the section column
        // has fresh content, we treat it as a new section anchor).
        const newSecCell = sectionCols
            .map((i) => r.cells[i])
            .find((v) => !isBlank(v) && String(v).trim() !== lastSectionName);

        if (newSecCell) {
            const name = String(newSecCell).trim();
            lastSectionName = name;
            currentSection = { rowIndex: r.index, name };
            sections.push(currentSection);
        } else if (r.role === 'S' && sectionCols.length === 0) {
            // No section column was identified — the row IS the section title
            const name = String(r.cells.find((c) => !isBlank(c)) || '').trim();
            if (name && name !== lastSectionName) {
                lastSectionName = name;
                currentSection = { rowIndex: r.index, name };
                sections.push(currentSection);
            }
        }
        r.parentSectionIndex = currentSection ? currentSection.rowIndex : null;
        r.section = currentSection ? currentSection.name : 'General';

        // Capture the first question text and answer (if present)
        if (r.role === 'Q') {
            const qCol = questionCols[0];
            r.questionText = qCol !== undefined ? String(r.cells[qCol] || '').trim() : '';
            const aCols = columns.filter((c) => c.kind === 'answer').map((c) => c.index);
            r.answerText = aCols.length > 0 ? String(r.cells[aCols[0]] || '').trim() : '';
        }
    }
    return sections;
}

/**
 * Optional LLM refinement when overallConfidence is too low or column kinds
 * are largely "unknown". Returns a partial { columns, rows } override or null.
 */
async function refineWithLLM(sheet) {
    if (!process.env.GROQ_API_KEY) return null;

    const sample = sheet.rows
        .slice(0, 30)
        .map((r, i) => `R${i + 1}: ${r.cells.map((c) => String(c).slice(0, 60)).join(' | ')}`)
        .join('\n');

    const colLine = sheet.columns
        .map((c) => `${c.letter}: header="${c.header}" currentKind=${c.kind}`)
        .join('\n');

    const prompt = `You are an expert spreadsheet structure analyzer. Below is a sample of rows from one sheet of an uploaded RFP / questionnaire. Return ONLY valid JSON in this exact shape:
{
  "columns": [{"index": 0, "kind": "index|section|question|answer|description|unknown"}],
  "rows":    [{"index": 0, "role": "H|S|Q|A|D|I"}]
}
Rules:
- Use H only for the column-header row.
- Use S for rows that introduce a new topical area / category (no question content).
- Use Q for rows containing an actual question / requirement to answer.
- Use D for instructions, notes, descriptions that are NOT questions.
- Use I for blank or purely decorative rows.
- Index numbers refer to 0-based positions in the sample below.

Columns:
${colLine}

Sample rows:
${sample}`;

    try {
        const resp = await callGroqWithRetry({
            model: GROQ_TEXT_MODEL,
            messages: [
                { role: 'system', content: 'Return ONLY valid JSON, no markdown, no preamble.' },
                { role: 'user', content: prompt },
            ],
            temperature: 0.1,
        });
        if (!resp) return null;
        const data = await resp.json();
        const raw = data.choices?.[0]?.message?.content || '';
        const parsed = safeParseJSON(raw);
        if (!parsed || (!parsed.columns && !parsed.rows)) return null;
        return parsed;
    } catch (err) {
        console.warn('[sheetClassifier] LLM refine failed:', err.message);
        return null;
    }
}

function applyLLMOverride(sheet, override) {
    if (!override) return;
    if (Array.isArray(override.columns)) {
        for (const c of override.columns) {
            const target = sheet.columns[c.index];
            if (!target) continue;
            const kind = String(c.kind || '').toLowerCase();
            if (['index', 'section', 'question', 'answer', 'description', 'unknown'].includes(kind)) {
                target.kind = kind;
                target.role = KIND_TO_ROLE[kind] || null;
                target.confidence = Math.max(target.confidence, 0.85);
                target.source = 'llm';
            }
        }
    }
    if (Array.isArray(override.rows)) {
        for (const r of override.rows) {
            const target = sheet.rows[r.index];
            if (!target) continue;
            const role = String(r.role || '').toUpperCase();
            if (['H', 'S', 'Q', 'A', 'D', 'I'].includes(role)) {
                target.role = role;
                target.confidence = Math.max(target.confidence, 0.85);
                target.source = 'llm';
            }
        }
    }
}

// ────────────────────────────── orchestrator ──────────────────────────────

async function analyzeWorkbook(filePath, opts = {}) {
    const stage = opts.stage || 'full';
    if (!fs.existsSync(filePath)) {
        throw new Error(`File not found at path: ${filePath}`);
    }

    const { fileType, sheets: rawSheets } = loadWorkbook(filePath);

    const analyzedSheets = [];
    let totalQuestions = 0;
    let totalSections = 0;

    for (const raw of rawSheets) {
        const headerRowIdx = detectHeaderRow(raw.rows);
        const columns = classifyColumns(raw.rows, headerRowIdx, raw.width);

        const rows = raw.rows.map((cells, i) => {
            if (i === headerRowIdx) {
                return { index: i, cells, role: 'H', confidence: 1, weight: 0 };
            }
            const r = classifyRow(cells, columns);
            return { index: i, cells, role: r.role, confidence: r.confidence, weight: r.weight };
        });

        // Roll up confidence
        const considered = rows.filter((r) => r.weight > 0);
        const overallConfidence = considered.length === 0
            ? 0
            : considered.reduce((s, r) => s + r.confidence, 0) / considered.length;

        let sheet = {
            name: raw.name,
            index: raw.index,
            totalRows: rows.length,
            totalCols: raw.width,
            headerRowIndex: headerRowIdx,
            columns,
            rows,
            overallConfidence: Number(overallConfidence.toFixed(2)),
        };

        // Optional LLM refinement
        const hasUnknownCols = columns.some((c) => c.kind === 'unknown');
        if (stage === 'full' && (overallConfidence < LLM_THRESHOLD || hasUnknownCols)) {
            const override = await refineWithLLM(sheet);
            applyLLMOverride(sheet, override);
        }

        // Attach sections AFTER any LLM override has reshuffled roles
        const sections = attachSections(sheet.rows, sheet.columns);

        const counts = sheet.rows.reduce(
            (acc, r) => {
                acc[r.role] = (acc[r.role] || 0) + 1;
                return acc;
            },
            { H: 0, S: 0, Q: 0, A: 0, D: 0, I: 0 }
        );

        // sectionCount = distinct sections discovered (more meaningful for the
        // toolbar pill than the count of rows literally tagged "S", because a
        // row that introduces a section AND carries a question is tagged "Q").
        const distinctSectionCount = sections.length;

        sheet = {
            ...sheet,
            sections,
            sectionCount: distinctSectionCount,
            questionCount: counts.Q,
            headerCount: counts.H,
            descriptionCount: counts.D,
            ignoredCount: counts.I,
        };

        totalQuestions += counts.Q;
        totalSections += distinctSectionCount;
        analyzedSheets.push(sheet);
    }

    return {
        fileType,
        sheets: analyzedSheets,
        totalSheets: analyzedSheets.length,
        totalQuestions,
        totalSections,
    };
}

module.exports = { analyzeWorkbook };
