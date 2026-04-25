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
