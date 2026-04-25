import API from '../api/axios';

/**
 * GET /api/library
 * Search Q&A and Documents using Hybrid Search
 */
export const searchLibrary = async (params) => {
    const { data } = await API.get('/library', { params });
    return data;
};

/**
 * POST /api/library/qa
 * Create new Q&A pair
 */
export const createQAPair = async (qaData) => {
    const { data } = await API.post('/library/qa', qaData);
    return data;
};

/**
 * PUT /api/library/qa/:id
 * Update Q&A pair
 */
export const updateQAPair = async (id, qaData) => {
    const { data } = await API.put(`/library/qa/${id}`, qaData);
    return data;
};

/**
 * DELETE /api/library/qa/:id
 */
export const deleteQAPair = async (id) => {
    const { data } = await API.delete(`/library/qa/${id}`);
    return data;
};

/**
 * POST /api/library/upload
 * Upload a document file (processed by BOTH default and docling parsers)
 */
export const uploadDocument = async (file, category = '', tags = '') => {
    const formData = new FormData();
    formData.append('file', file);
    if (category) formData.append('category', category);
    if (tags) formData.append('tags', tags);
    const { data } = await API.post('/library/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
};

/**
 * DELETE /api/library/document/:id
 */
export const deleteDocument = async (id) => {
    const { data } = await API.delete(`/library/document/${id}`);
    return data;
};

/**
 * GET /api/library/document/:id/chunks
 */
export const getDocumentChunks = async (id) => {
    const { data } = await API.get(`/library/document/${id}/chunks`);
    return data;
};

/**
 * GET /api/library/document/download/:id
 */
export const downloadDocument = (id) => {
    const token = localStorage.getItem('token');
    window.open(`http://localhost:5000/api/library/document/download/${id}?token=${token}`, '_blank');
};

/**
 * POST /api/library/usage
 */
export const trackUsage = async (id, type) => {
    const { data } = await API.post('/library/usage', { id, type });
    return data;
};

/**
 * POST /api/library/rate
 */
export const updateRating = async (id, type, rating) => {
    const { data } = await API.post('/library/rate', { id, type, rating });
    return data;
};
