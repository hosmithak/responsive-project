/**
 * One-shot cleanup for old ProjectQuestion rows that were inserted before the
 * import-document route gained de-duplication and proper status semantics.
 *
 * Usage (run from /server):
 *   node cleanup_imported_questions.js                 # dry-run, prints counts
 *   node cleanup_imported_questions.js --apply         # delete project questions that were:
 *                                                      #   - imported (no sourceFile yet) AND
 *                                                      #   - have empty answer text
 *   node cleanup_imported_questions.js --project=<id>  # scope cleanup to one project
 *
 * The script does NOT touch the QAPair (Content Library) collection.
 */

require('dotenv').config();
const mongoose = require('mongoose');
const ProjectQuestion = require('./src/models/ProjectQuestion');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const projectArg = args.find((a) => a.startsWith('--project='));
const projectId = projectArg ? projectArg.split('=')[1] : null;

(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('[cleanup] connected');

    const filter = { sourceFile: { $in: [null, undefined] } };
    if (projectId) filter.projectId = new mongoose.Types.ObjectId(projectId);

    const candidates = await ProjectQuestion.find(filter).lean();
    const stale = candidates.filter(
        (q) => !q.answer || String(q.answer).trim() === ''
    );

    console.log(
        `[cleanup] candidates without sourceFile: ${candidates.length} | ` +
        `with empty answer (would delete): ${stale.length}` +
        (projectId ? ` | scoped to project ${projectId}` : '')
    );

    if (stale.length > 0 && !apply) {
        const sample = stale.slice(0, 5).map((q) => `  - ${q.section} :: ${q.question.slice(0, 60)}…`);
        console.log('[cleanup] sample of rows that would be deleted:\n' + sample.join('\n'));
        console.log('[cleanup] re-run with --apply to actually delete.');
    } else if (stale.length > 0 && apply) {
        const ids = stale.map((q) => q._id);
        const result = await ProjectQuestion.deleteMany({ _id: { $in: ids } });
        console.log(`[cleanup] deleted ${result.deletedCount} stale ProjectQuestion rows.`);
    } else {
        console.log('[cleanup] nothing to do.');
    }

    await mongoose.disconnect();
    console.log('[cleanup] done');
})().catch((e) => {
    console.error('[cleanup] error:', e);
    process.exit(1);
});
