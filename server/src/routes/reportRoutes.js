const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');
const QAPair = require('../models/QAPair');
const Document = require('../models/Document');
const User = require('../models/User');

/**
 * @route   GET /api/reports/stats
 * @desc    Get real aggregated statistics for the executive dashboard
 */
router.get('/stats', protect, async (req, res) => {
    try {
        const userId = req.user.id;

        // 1. Projects stats
        const projects = await Project.find({ members: userId }).populate('createdBy', 'name');
        const projectCount = projects.length;

        // 2. Questions stats
        const questions = await ProjectQuestion.find({
            projectId: { $in: projects.map(p => p._id) }
        });
        const questionCount = questions.length;
        const answeredCount = questions.filter(q => q.status === 'COMPLETED').length;

        // Calculate Shortest, Longest, Average
        const projectQuestionCounts = projects.map(p => {
            return questions.filter(q => q.projectId.toString() === p._id.toString()).length;
        }).filter(count => count > 0);

        const shortest = projectQuestionCounts.length > 0 ? Math.min(...projectQuestionCounts) : 0;
        const longest = projectQuestionCounts.length > 0 ? Math.max(...projectQuestionCounts) : 0;
        const average = projectCount > 0 ? Math.round(questionCount / projectCount) : 0;

        // 3. Content Library stats
        const libraryCount = await QAPair.countDocuments({ createdBy: userId });
        const documentCount = await Document.countDocuments({ uploadedBy: userId });

        // 4. Group by Month (Project Timeline - Last 14 months)
        const timelineData = [];
        const now = new Date();
        for (let i = 13; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthLabel = d.toLocaleString('default', { month: 'short' }) + ' ' + d.getFullYear();
            
            const created = projects.filter(p => {
                const pDate = new Date(p.createdAt);
                return pDate.getMonth() === d.getMonth() && pDate.getFullYear() === d.getFullYear();
            }).length;
            
            const completed = projects.filter(p => {
                const pDate = new Date(p.createdAt);
                return pDate.getMonth() === d.getMonth() && pDate.getFullYear() === d.getFullYear() && p.status === 'COMPLETED';
            }).length;

            timelineData.push({ name: monthLabel, created, completed });
        }

        // 5. Stage Data (Match Screenshot)
        const stages = [
            { name: 'Opportunity', color: '#76bc21' },
            { name: 'Review', color: '#166534' },
            { name: 'Submitted', color: '#1e40af' },
            { name: 'Completed', color: '#374151' },
            { name: 'Draft', color: '#64748b' },
            { name: 'Won', color: '#22c55e' },
            { name: 'Lost', color: '#ef4444' },
            { name: 'No Result', color: '#94a3b8' }
        ];

        const stageData = stages.map(s => ({
            name: s.name,
            value: projects.filter(p => p.stage === s.name).length,
            color: s.color
        }));

        // 6. Project Type Data
        const types = [
            { name: 'RFP', color: '#76bc21' },
            { name: 'RFI', color: '#039be5' },
            { name: 'RFQ', color: '#f59e0b' },
            { name: 'Other', color: '#1e40af' }
        ];

        const projectTypeData = types.map(t => ({
            name: t.name,
            value: projectCount > 0 ? parseFloat(((projects.filter(p => p.type === t.name).length / projectCount) * 100).toFixed(1)) : 0,
            color: t.color
        }));

        // 7. Team Participation (Top 5 Authors)
        const participationMap = {};
        projects.forEach(p => {
            if (p.createdBy) {
                const name = p.createdBy.name || 'Unknown';
                participationMap[name] = (participationMap[name] || 0) + 1;
            }
        });

        const participationData = Object.entries(participationMap)
            .map(([name, value]) => ({ name: name.split(' ').map(n => n[0]).join(''), fullName: name, value }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5);

        res.json({
            summary: {
                projects: projectCount,
                sections: projects.reduce((acc, p) => acc + (p.sections || 0), 0),
                questions: questionCount,
                answered: answeredCount,
                libraryItems: libraryCount,
                documents: documentCount,
                shortest,
                longest,
                average
            },
            timelineData,
            stageData,
            projectTypeData,
            participationData
        });
    } catch (error) {
        console.error('Stats Error:', error);
        res.status(500).json({ message: 'Failed to fetch dashboard statistics' });
    }
});

module.exports = router;
