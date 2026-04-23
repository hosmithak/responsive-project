const mongoose = require('mongoose');

const documentChunkSchema = new mongoose.Schema({
    filename: { type: String, required: true },
    type: { type: String, enum: ['text', 'table', 'image'], default: 'text' },
    content: { type: String, required: true },
    embedding: { type: [Number], required: true }, // 384 dimensions for all-MiniLM-L6-v2
    section: { type: String, default: 'General' },
    tableMetadata: {
        tableName: String,
        headers: [String],
        totalRows: Number,
        chunkRowStart: Number,
        chunkRowEnd: Number
    }
});

module.exports = mongoose.model('DocumentChunk', documentChunkSchema);
