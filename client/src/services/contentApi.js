import API from '../api/axios';

// Add new Q&A content
export const addContent = async ({ question, answer, category, tags }) => {
    const { data } = await API.post('/content', { question, answer, category, tags });
    return data;
};

// Get all content (optional filters)
export const getContent = async ({ category, tags } = {}) => {
    const params = {};
    if (category) params.category = category;
    if (tags) params.tags = tags;
    const { data } = await API.get('/content', { params });
    return data;
};

// Delete a content item by id
export const deleteContent = async (id) => {
    const { data } = await API.delete(`/content/${id}`);
    return data;
};
