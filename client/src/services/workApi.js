import axios from 'axios';

const API_URL = 'http://localhost:5000/api/work';

const getHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
});

export const getWorkProjects = async () => {
    const res = await axios.get(`${API_URL}/projects`, getHeaders());
    return res.data;
};

export const getProjectQuestions = async (id) => {
    const res = await axios.get(`${API_URL}/projects/${id}/questions`, getHeaders());
    return res.data;
};

export const updateQuestion = async (id, data) => {
    const res = await axios.put(`${API_URL}/questions/${id}`, data, getHeaders());
    return res.data;
};

export const bulkUpdateQuestions = async (ids, data) => {
    const res = await axios.post(`${API_URL}/questions/bulk-update`, { ids, ...data }, getHeaders());
    return res.data;
};

export const deleteProject = async (id) => {
    const res = await axios.delete(`${API_URL}/projects/${id}`, getHeaders());
    return res.data;
};
