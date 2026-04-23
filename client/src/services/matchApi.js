import API from '../api/axios';

/**
 * POST /api/match
 * Find the best matching answer from the Content Library.
 *
 * @param {string} question - the user's question
 * @returns {{ answer, confidence, matchType, topMatches, ... }}
 */
export const matchQuestion = async (question) => {
    const { data } = await API.post('/match', { question });
    return data;
};
