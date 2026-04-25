import API from '../api/axios';

/**
 * GET /api/projects
 * List all projects
 */
export const getProjects = async () => {
    const { data } = await API.get('/projects');
    return data;
};

export const createProject = async (projectData) => {
    const { data } = await API.post('/projects', projectData);
    return data;
};

/**
 * POST /api/projects/upload    
 * Create project and automatically extract/answer questions from file
 */
export const createAutomatedProject = async (formData) => {
    const { data } = await API.post('/projects/upload', formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    });
    return data;
};

/**
 * POST /api/projects/:id/upload-document
 * Upload a document to an existing project
 */
export const uploadProjectDocument = async (projectId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await API.post(`/projects/${projectId}/upload-document`, formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    });
    return data;
};

/**
 * PUT /api/projects/:id
 * Update project details
 */
export const updateProject = async (id, projectData) => {
    const { data } = await API.put(`/projects/${id}`, projectData);
    return data;
};

/**
 * PUT /api/projects/questions/:questionId
 * Update a project question and optionally sync to Content Library
 */
export const updateProjectQuestion = async (questionId, updateData) => {
    const { data } = await API.put(`/projects/questions/${questionId}`, updateData);
    return data;
};

/**
 * GET /api/projects/:id
 * Get project and its questions
 */
export const getProjectDetail = async (id) => {
    const { data } = await API.get(`/projects/${id}`);
    return data;
};

/**
 * POST /api/projects/:id/questions
 * Bulk add questions to existing project
 */
export const addProjectQuestions = async (projectId, questions) => {
    const { data } = await API.post(`/projects/${projectId}/questions`, { questions });
    return data;
};

/**
 * PUT /api/projects/questions/:id/assign
 * Assign user to question
 */
export const assignQuestion = async (questionId, userId) => {
    const { data } = await API.put(`/projects/questions/${questionId}/assign`, { assignedTo: userId });
    return data;
};

/**
 * PUT /api/projects/questions/:id/status
 * Update status
 */
export const updateQuestionStatus = async (questionId, status) => {
    const { data } = await API.put(`/projects/questions/${questionId}/status`, { status });
    return data;
};

/**
 * PUT /api/projects/questions/:id/answer
 * Override answer
 */
export const updateQuestionAnswer = async (questionId, refinedAnswer) => {
    const { data } = await API.put(`/projects/questions/${questionId}/answer`, { refinedAnswer });
    return data;
};

/**
 * GET /api/projects/users/search
 * Fetch potential project members
 */
export const searchUsers = async () => {
    const { data } = await API.get('/projects/users/search');
    return data;
};

/**
 * POST /api/projects/:id/analyze-document
 * Run the structural classifier on the uploaded document and return the
 * per-sheet, per-row, per-column role map used by the import grid.
 *
 * @param {string} projectId
 * @param {string} filePath  Path returned by /upload-document
 * @param {'basic'|'full'} stage  'basic' skips LLM refinement (used to drive
 *                                the "Analysis Complete" step); 'full' runs
 *                                the complete pipeline.
 */
export const analyzeProjectDocument = async (projectId, filePath, stage = 'full') => {
    const { data } = await API.post(`/projects/${projectId}/analyze-document`, { filePath, stage });
    return data;
};

/**
 * POST /api/projects/:id/import-document
 * Persist the user-edited survey structure into ProjectQuestion records.
 *
 * @param {string} projectId
 * @param {{ fileName: string, sheets: Array }} payload
 */
export const importProjectDocument = async (projectId, payload) => {
    const { data } = await API.post(`/projects/${projectId}/import-document`, payload);
    return data;
};

/**
 * POST /api/projects/:id/quality-check
 * Run heuristic quality checks on the project's questions and return any
 * issues found. Optionally restricted to a subset of `${file}::${section}` keys.
 *
 * @param {string} projectId
 * @param {string[] | undefined} sectionKeys
 */
export const runProjectQualityCheck = async (projectId, sectionKeys) => {
    const body = Array.isArray(sectionKeys) && sectionKeys.length > 0 ? { sectionKeys } : {};
    const { data } = await API.post(`/projects/${projectId}/quality-check`, body);
    return data;
};

/**
 * POST /api/projects/:id/ai-draft
 * Run AI Draft against the selected sections of a project. Each question
 * is dispatched through the answer service which respects the supplied
 * content sources (`'qa_pairs'` and/or `'documents'`).
 *
 * @param {string} projectId
 * @param {{
 *   sectionKeys?: string[],
 *   contentTypes?: ('qa_pairs'|'documents')[],
 *   instructions?: string,
 *   language?: string
 * }} payload
 */
export const runProjectAiDraft = async (projectId, payload = {}) => {
    const { data } = await API.post(`/projects/${projectId}/ai-draft`, payload);
    return data;
};
