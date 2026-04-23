const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');
const User = require('../models/User');

/**
 * POST /api/projects
 * Create a new RFP project
 */
router.post('/', protect, async (req, res) => {
    try {
        const { name, description, members = [] } = req.body;

        // Ensure creator is a member
        const allMembers = Array.from(new Set([...members, req.user.id]));

        const project = new Project({
            name,
            description,
            createdBy: req.user.id,
            members: allMembers
        });

        await project.save();
        res.status(201).json(project);
    } catch (error) {
        res.status(500).json({ message: 'Project creation failed', error: error.message });
    }
});

/**
 * GET /api/projects
 * List all projects the user is a member of
 */
router.get('/', protect, async (req, res) => {
    try {
        const projects = await Project.find({ members: req.user.id })
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });
        res.status(200).json(projects);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch projects', error: error.message });
    }
});

/**
 * GET /api/projects/:id
 * Get project details and all its questions
 */
router.get('/:id', protect, async (req, res) => {
    try {
        const project = await Project.findOne({
            _id: req.params.id,
            members: req.user.id
        }).populate('members', 'name email');

        if (!project) {
            return res.status(404).json({ message: 'Project not found or access denied' });
        }

        const questions = await ProjectQuestion.find({ projectId: project._id })
            .populate('assignedTo', 'name email');

        res.status(200).json({ project, questions });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch project details', error: error.message });
    }
});

/**
 * POST /api/projects/:id/questions
 * Add multiple questions to a project (e.g. from RFP extraction)
 */
router.post('/:id/questions', protect, async (req, res) => {
    try {
        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const { questions } = req.body; // Array of { question, answer, refinedAnswer, confidence }

        if (!Array.isArray(questions)) {
            return res.status(400).json({ message: 'Questions must be an array' });
        }

        const questionDocs = questions.map(q => ({
            projectId: project._id,
            question: q.question,
            answer: q.rawAnswer || q.answer,
            refinedAnswer: q.answer, // Assuming the primary 'answer' passed is the refined one
            confidence: q.confidence || 0,
            status: 'UNASSIGNED'
        }));

        const savedQuestions = await ProjectQuestion.insertMany(questionDocs);
        res.status(201).json(savedQuestions);
    } catch (error) {
        res.status(500).json({ message: 'Failed to add questions', error: error.message });
    }
});

/**
 * PUT /api/questions/:id/assign
 * Assign a question to a user
 */
router.put('/questions/:id/assign', protect, async (req, res) => {
    try {
        const { assignedTo } = req.body;
        const question = await ProjectQuestion.findById(req.params.id);

        if (!question) return res.status(404).json({ message: 'Question not found' });

        question.assignedTo = assignedTo || null;
        if (assignedTo && question.status === 'UNASSIGNED') {
            question.status = 'IN_PROGRESS';
        }

        await question.save();
        res.status(200).json(question);
    } catch (error) {
        res.status(500).json({ message: 'Assignment failed', error: error.message });
    }
});

/**
 * PUT /api/questions/:id/status
 * Update question status
 */
router.put('/questions/:id/status', protect, async (req, res) => {
    try {
        const { status } = req.body;
        const question = await ProjectQuestion.findByIdAndUpdate(
            req.params.id,
            { status },
            { new: true }
        );
        res.status(200).json(question);
    } catch (error) {
        res.status(500).json({ message: 'Status update failed', error: error.message });
    }
});

/**
 * PUT /api/questions/:id/answer
 * Manual override of answer
 */
router.put('/questions/:id/answer', protect, async (req, res) => {
    try {
        const { refinedAnswer } = req.body;
        const question = await ProjectQuestion.findByIdAndUpdate(
            req.params.id,
            { refinedAnswer, status: 'COMPLETED' },
            { new: true }
        );
        res.status(200).json(question);
    } catch (error) {
        res.status(500).json({ message: 'Answer update failed', error: error.message });
    }
});

/**
 * GET /api/projects/users
 * Search for users to add to projects
 */
router.get('/users/search', protect, async (req, res) => {
    try {
        const users = await User.find({}, 'name email').limit(10);
        res.status(200).json(users);
    } catch (error) {
        res.status(500).json({ message: 'Failed to find users' });
    }
});

module.exports = router;
