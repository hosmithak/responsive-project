const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    members: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    status: {
        type: String,
        enum: ['ACTIVE', 'COMPLETED', 'ARCHIVED'],
        default: 'ACTIVE'
    },
    clientName: { type: String, trim: true },
    dueDate: { type: Date },
    dueTime: { type: String, trim: true },
    timezone: { type: String, trim: true },
    category: { type: String, trim: true },
    primaryContacts: { type: String, trim: true },
    clientAddress1: { type: String, trim: true },
    clientAddress2: { type: String, trim: true },
    clientPhone: { type: String, trim: true },
    clientEmail: { type: String, trim: true },
    stage: {
        type: String,
        enum: ['Opportunity', 'Review', 'Submitted', 'Completed', 'Draft', 'Won', 'Lost', 'No Result'],
        default: 'Opportunity'
    },
    type: {
        type: String,
        enum: ['RFP', 'RFI', 'RFQ', 'Other'],
        default: 'RFP'
    },
    value: { type: Number, default: 0 },
    sections: { type: Number, default: 1 },
    comments: { type: String, trim: true },
    rfpFile: { type: String },
    // Cached structural analysis of the most recently uploaded RFP document.
    // Populated by POST /api/projects/:id/analyze-document so the user can
    // re-open the import grid without re-running the heavy parser.
    importDraft: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Project', projectSchema);
