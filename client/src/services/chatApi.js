import API from '../api/axios';

/**
 * POST /api/match
 * Send a question and get the best answer from Q&A or Documents.
 */
export const askQuestion = async (question) => {
    const { data } = await API.post('/match', { question });
    return data;
};
