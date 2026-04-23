const mongoose = require('mongoose');

const projectQuestionSchema = new mongoose.Schema({
    projectId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Project',
        required: true
    },
    question: {
        type: String,
        required: true
    },
    answer: {
        type: String
    },
    refinedAnswer: {
        type: String
    },
    assignedTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    status: {
        type: String,
        enum: ['UNASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
        default: 'UNASSIGNED'
    },
    confidence: {
        type: Number,
        default: 0
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('ProjectQuestion', projectQuestionSchema);
