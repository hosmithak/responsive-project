import API from '../api/axios';

/**
 * POST /api/rfp/process
 * Process an array of questions through the semantic matching engine.
 *
 * @param {string[]} questions
 * @returns {{ summary, results }}
 */
export const processRFP = async (questions) => {
    const { data } = await API.post('/rfp/process', { questions });
    return data;
};

/**
 * POST /api/rfp/upload
 * Upload a .txt or .csv file of questions (one per line).
 *
 * @param {File} file
 * @returns {{ summary, results }}
 */
export const uploadRFP = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await API.post('/rfp/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
};

/**
 * POST /api/upload/questions
 * Upload a document (PDF/DOCX/TXT), extract questions, and generate answers.
 *
 * @param {File} file
 * @returns {{ questionsExtracted, results, summary }}
 */
export const extractQuestionsFromFile = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await API.post('/upload/questions', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
};
