const mongoose = require('mongoose');

const qaPairSchema = new mongoose.Schema(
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
        rating: { type: Number, default: 0, min: 0, max: 5 },
        usageCount: { type: Number, default: 0 },
    },
    { timestamps: true }
);

// Index for efficient category and tag filtering
qaPairSchema.index({ category: 1 });
qaPairSchema.index({ tags: 1 });

module.exports = mongoose.model('QAPair', qaPairSchema);
