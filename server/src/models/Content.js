const mongoose = require('mongoose');

const contentSchema = new mongoose.Schema(
    {
        question: {
            type: String,
            required: [true, 'Question is required'],
            trim: true,
        },
        answer: {
            type: String,
            required: [true, 'Answer is required'],
            trim: true,
        },
        embedding: {
            type: [Number],
            default: [],
        },
        category: {
            type: String,
            default: 'General',
            trim: true,
        },
        tags: {
            type: [String],
            default: [],
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
    },
    { timestamps: true }
);

// Index for efficient category and tag filtering
contentSchema.index({ category: 1 });
contentSchema.index({ tags: 1 });

module.exports = mongoose.model('Content', contentSchema);
