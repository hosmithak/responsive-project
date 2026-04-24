const mongoose = require('mongoose');

const documentChunkSchema = new mongoose.Schema({
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
    filename: { type: String, required: true },
    type: { type: String, enum: ['text', 'table', 'image'], default: 'text' },
    content: { type: String, required: true },
    embedding: { type: [Number], required: true },
    section: { type: String, default: 'General' },
    tableMetadata: {
        tableName: String,
        headers: [String],
        totalRows: Number,
        chunkRowStart: Number,
        chunkRowEnd: Number
    },
    metadata: {
        page: Number,
        position: Number
    }
});

module.exports = mongoose.model('DocumentChunk', documentChunkSchema);
