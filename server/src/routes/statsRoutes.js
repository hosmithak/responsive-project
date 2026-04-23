const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Content = require('../models/Content');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');

/**
 * GET /api/stats
 * 
 * Get high-level statistics for the dashboard
 */
router.get('/', protect, async (req, res) => {
    try {
        const qaCount = await Content.countDocuments();
        const activeProjects = await Project.countDocuments({ members: req.user._id, status: 'ACTIVE' });

        // Calculate Win Rate (Placeholder logic: Completed projects vs Total projects)
        const totalProjects = await Project.countDocuments({ members: req.user._id });
        const completedProjects = await Project.countDocuments({ members: req.user._id, status: 'COMPLETED' });
        const winRate = totalProjects > 0 ? (completedProjects / totalProjects * 100).toFixed(0) + '%' : '—';

        // Calculate Average Progress across active projects
        const questionsCount = await ProjectQuestion.countDocuments();
        const completedQuestions = await ProjectQuestion.countDocuments({ status: 'COMPLETED' });
        const progress = questionsCount > 0 ? (completedQuestions / questionsCount * 100).toFixed(0) + '%' : '—';

        // Dynamic counts based on categories
        const categories = await Content.distinct('category');

        res.status(200).json({
            qaPairs: qaCount,
            activeProjects: activeProjects,
            categoriesCount: categories.length,
            winRate: winRate,
            avgCompletion: progress.replace('%', '')
        });
    } catch (error) {
        console.error('Stats fetch error:', error);
        res.status(500).json({ message: 'Failed to fetch stats' });
    }
});

module.exports = router;
