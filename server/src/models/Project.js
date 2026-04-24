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
    rfpFile: { type: String },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Project', projectSchema);
