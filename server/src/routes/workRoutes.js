const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');
const User = require('../models/User');

/**
 * GET /api/work/projects
 * Return all projects for logged-in user with derived stats
 */
router.get('/projects', protect, async (req, res) => {
    try {
        const projects = await Project.find({ members: req.user.id })
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });

        const enrichedProjects = await Promise.all(projects.map(async (project) => {
            const questions = await ProjectQuestion.find({ projectId: project._id });
            const totalQuestions = questions.length;
            const completedQuestions = questions.filter(q => q.status === 'COMPLETED').length;
            const completionPercentage = totalQuestions > 0
                ? Math.round((completedQuestions / totalQuestions) * 100)
                : 0;

            return {
                ...project.toObject(),
                totalQuestions,
                completedQuestions,
                completionPercentage
            };
        }));

        res.status(200).json(enrichedProjects);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch projects', error: error.message });
    }
});

/**
 * GET /api/work/projects/:id/questions
 * Return all questions for a project with statistics
 */
router.get('/projects/:id/questions', protect, async (req, res) => {
    try {
        const project = await Project.findOne({
            _id: req.params.id,
            members: req.user.id
        });

        if (!project) {
            return res.status(404).json({ message: 'Project not found' });
        }

        const questions = await ProjectQuestion.find({ projectId: project._id })
            .populate('assignedTo', 'name email');

        res.status(200).json(questions);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch questions', error: error.message });
    }
});

/**
 * PUT /api/work/questions/:id
 * General purpose update for questions (bulk or single)
 */
router.put('/questions/:id', protect, async (req, res) => {
    try {
        const { answer, refinedAnswer, status, assignedTo } = req.body;

        const updateData = {};
        if (answer !== undefined) updateData.answer = answer;
        if (refinedAnswer !== undefined) updateData.refinedAnswer = refinedAnswer;
        if (status !== undefined) updateData.status = status;
        if (assignedTo !== undefined) updateData.assignedTo = assignedTo || null;

        const question = await ProjectQuestion.findByIdAndUpdate(
            req.params.id,
            { $set: updateData },
            { new: true }
        );

        if (!question) return res.status(404).json({ message: 'Question not found' });

        res.status(200).json(question);
    } catch (error) {
        res.status(500).json({ message: 'Update failed', error: error.message });
    }
});

/**
 * POST /api/work/questions/bulk-update
 * Bulk update multiple questions (status or assignment)
 */
router.post('/questions/bulk-update', protect, async (req, res) => {
    try {
        const { ids, status, assignedTo } = req.body;

        if (!Array.isArray(ids)) {
            return res.status(400).json({ message: 'IDs must be an array' });
        }

        const updateData = {};
        if (status !== undefined) updateData.status = status;
        if (assignedTo !== undefined) updateData.assignedTo = assignedTo || null;

        await ProjectQuestion.updateMany(
            { _id: { $in: ids } },
            { $set: updateData }
        );

        res.status(200).json({ message: `Successfully updated ${ids.length} questions` });
    } catch (error) {
        res.status(500).json({ message: 'Bulk update failed', error: error.message });
    }
});

/**
 * DELETE /api/work/projects/:id
 * Delete project and associated questions
 */
router.delete('/projects/:id', protect, async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ message: 'Project not found' });

        // Check permission (Creator or Admin)
        if (project.createdBy.toString() !== req.user.id && req.user.role !== 'ADMIN') {
            return res.status(403).json({ message: 'Only the creator or an admin can delete a project' });
        }

        await ProjectQuestion.deleteMany({ projectId: project._id });
        await Project.findByIdAndDelete(project._id);

        res.status(200).json({ message: 'Project and associated questions deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Deletion failed', error: error.message });
    }
});

module.exports = router;
