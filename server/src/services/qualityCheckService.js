/**
 * qualityCheckService.js
 * -----------------------------------------------------------------------------
 * Heuristic quality check for ProjectQuestion answers. Flags common issues
 * an answering team would want to catch before exporting an RFP response.
 *
 * Issue categories:
 *   - missing       answer is blank
 *   - too_short     answer < MIN_WORDS words
 *   - too_long      answer > MAX_WORDS words
 *   - placeholder   contains TODO / FIXME / TBD / lorem-ipsum / "your answer here"
 *   - duplicate     identical answer used for multiple distinct questions
 *   - non_responsive answer doesn't actually address the question
 *                   (very weak heuristic: ends with "?" or is a single token)
 *
 * The result is a per-question array of issue codes, plus a summary count.
 * No LLM dependency — runs offline so the screen always works. Future work
 * could optionally route ambiguous cases through groqVisionService.
 */

const MIN_WORDS = 4;
const MAX_WORDS = 400;

const PLACEHOLDER_PATTERNS = [
    /\btodo\b/i,
    /\bfixme\b/i,
    /\btbd\b/i,
    /\btba\b/i,
    /\bn\/?a\b/i,                          // "N/A", "n/a"
    /\bplaceholder\b/i,
    /\byour\s+answer\s+here\b/i,
    /\blorem\s+ipsum\b/i,
    /\bxxx+/i,                             // "xxxx"
    /^\s*-\s*$/,                           // just a dash
];

function wordCount(text) {
    if (!text) return 0;
    return String(text).trim().split(/\s+/).filter(Boolean).length;
}

function normalize(text) {
    return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Run the quality check across an array of ProjectQuestion documents.
 *
 * @param {Array<{_id, question, answer, refinedAnswer, section, sourceFile, status}>} questions
 * @returns {{ issues: Array<{
 *     questionId, question, section, sourceFile,
 *     issueCodes: string[],
 *     answerPreview: string
 *  }>, summary: { total: number, byCode: Record<string, number> } }}
 */
function runQualityCheck(questions) {
    // Build duplicate index up-front
    const answerToIds = new Map();
    for (const q of questions) {
        const a = normalize(q.refinedAnswer || q.answer);
        if (!a) continue;
        if (!answerToIds.has(a)) answerToIds.set(a, []);
        answerToIds.get(a).push(String(q._id));
    }

    const issues = [];
    const byCode = {};
    const bump = (code) => { byCode[code] = (byCode[code] || 0) + 1; };

    for (const q of questions) {
        const answer = (q.refinedAnswer && q.refinedAnswer.trim()) || (q.answer || '').trim();
        const codes = [];

        if (!answer) {
            codes.push('missing');
        } else {
            const wc = wordCount(answer);
            if (wc < MIN_WORDS) codes.push('too_short');
            if (wc > MAX_WORDS) codes.push('too_long');

            for (const pat of PLACEHOLDER_PATTERNS) {
                if (pat.test(answer)) { codes.push('placeholder'); break; }
            }

            // Duplicate: same normalized answer used for ≥2 questions
            const normalized = normalize(answer);
            const dupIds = answerToIds.get(normalized) || [];
            if (dupIds.length > 1) codes.push('duplicate');

            // Non-responsive heuristic
            if (answer.length < 60 && /[?]\s*$/.test(answer)) codes.push('non_responsive');
        }

        if (codes.length > 0) {
            for (const c of codes) bump(c);
            issues.push({
                questionId: String(q._id),
                question: q.question,
                section: q.section || 'General',
                sourceFile: q.sourceFile || null,
                issueCodes: codes,
                answerPreview: answer.length > 160 ? answer.slice(0, 160) + '…' : answer
            });
        }
    }

    return {
        issues,
        summary: {
            total: issues.length,
            byCode
        }
    };
}

module.exports = { runQualityCheck };
