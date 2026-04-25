import API from '../api/axios';

/**
 * POST /api/match
 * Send a question and get the best answer from Q&A or Documents.
 * @param {string} question
 * @param {string} parserType - 'default' | 'docling' | 'both'
 */
export const askQuestion = async (question, parserType = 'both') => {
    const { data } = await API.post('/match', { question, parserType });
    return data;
};
