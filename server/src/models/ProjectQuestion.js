const mongoose = require('mongoose');

const projectQuestionSchema = new mongoose.Schema({
    projectId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Project',
        required: true
    },
    section: {
        type: String,
        default: 'General'
    },
    // Original file these questions were imported from. Used by the Sections
    // page to group sections under their source-document parent row.
    sourceFile: {
        type: String,
        default: null,
        index: true
    },
    question: {
        type: String,
        required: true
    },
    answer: {
        type: String,
        default: ''
    },
    refinedAnswer: {
        type: String,
        default: ''
    },
    words: { type: Number, default: 0 },
    chars: { type: Number, default: 0 },
    assignedTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    status: {
        type: String,
        enum: ['UNASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'REVIEWED'],
        default: 'UNASSIGNED'
    },
    isFlagged: { type: Boolean, default: false },
    confidence: { type: Number, default: 0 },
    source: { type: String, enum: ['content_library', 'document', 'manual', 'none'], default: 'none' },
    matchType: { type: String, enum: ['strong', 'medium', 'fallback', 'none'], default: 'none' },
    references: [{ type: String }],
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('ProjectQuestion', projectQuestionSchema);
