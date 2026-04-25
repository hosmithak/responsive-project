const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');
const User = require('../models/User');

const multer = require('multer');
const path = require('path');
const { processAutomatedRfp } = require('../services/automatedRfpService');
const QAPair = require('../models/QAPair');
const { generateEmbedding } = require('../services/embeddingService');

// Multer setup for project RFP files
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        cb(null, `${Date.now()}-${file.originalname}`);
    }
});
const upload = multer({ storage });

/**
 * POST /api/projects
 * Create a new RFP project
 */
router.post('/', protect, async (req, res) => {
    try {
        const { 
            name, description, members = [], clientName, dueDate, dueTime, timezone,
            stage, type, value, sections, category, primaryContacts,
            clientAddress1, clientAddress2, clientPhone, clientEmail, comments 
        } = req.body;

        const allMembers = Array.from(new Set([...members, req.user.id]));

        const project = new Project({
            name,
            description,
            createdBy: req.user.id,
            members: allMembers,
            clientName,
            dueDate,
            dueTime,
            timezone,
            stage,
            type,
            value,
            sections,
            category,
            primaryContacts,
            clientAddress1,
            clientAddress2,
            clientPhone,
            clientEmail,
            comments
        });

        await project.save();
        res.status(201).json(project);
    } catch (error) {
        res.status(500).json({ message: 'Project creation failed', error: error.message });
    }
});

/**
 * POST /api/projects/:id/upload-document
 * Upload a document to an existing project for import
 */
router.post('/:id/upload-document', protect, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const ext = path.extname(req.file.originalname).toLowerCase();
        let sheetCount = 1;
        let fileType = 'Document';

        // Determine file type and sheet count
        if (ext === '.xlsx' || ext === '.xls') {
            fileType = 'Excel File';
            try {
                const xlsx = require('xlsx');
                const workbook = xlsx.readFile(req.file.path);
                sheetCount = workbook.SheetNames.length;
            } catch (e) {
                sheetCount = 1;
            }
        } else if (ext === '.pdf') {
            fileType = 'PDF File';
        } else if (ext === '.docx') {
            fileType = 'Word Document';
        }

        // Store the file reference on the project
        project.rfpFile = req.file.path;
        await project.save();

        res.status(200).json({
            message: 'Document uploaded and analyzed successfully',
            fileName: req.file.originalname,
            fileType,
            sheetCount,
            filePath: req.file.path
        });
    } catch (error) {
        console.error('Document upload failed:', error);
        res.status(500).json({ message: 'Document upload failed', error: error.message });
    }
});

/**
 * POST /api/projects/upload
 * Create project and automatically extract/answer questions from file
 */
router.post('/upload', protect, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        const { name, clientName, dueDate } = req.body;

        // 1. Create the project first
        const project = new Project({
            name: name || `Project - ${req.file.originalname}`,
            clientName,
            dueDate,
            createdBy: req.user.id,
            members: [req.user.id],
            type: 'RFP',
            status: 'ACTIVE'
        });

        // 2. Process the RFP document
        const results = await processAutomatedRfp(req.file.path, req.file.originalname);
        
        project.rfpFile = results.excelPath;
        await project.save();

        // 3. Save extracted questions to database and sync to Content Library
        let savedToLibraryCount = 0;
        if (results.questions && results.questions.length > 0) {
            const questionDocs = results.questions.map(q => ({
                projectId: project._id,
                question: q.question,
                answer: q.answer,
                refinedAnswer: q.answer,
                confidence: parseFloat(q.confidence) || 0,
                status: 'COMPLETED'
            }));
            await ProjectQuestion.insertMany(questionDocs);

            // 4. Automatically Sync to Content Library
            const bulkOps = [];
            for (const q of results.questions) {
                if (!q.question || !q.answer) continue;

                // Check for exact duplicate in library
                const existing = await QAPair.findOne({ 
                    question: q.question, 
                    createdBy: req.user.id 
                });

                if (!existing) {
                    try {
                        // Generate embedding for question + answer
                        const embedding = await generateEmbedding(`${q.question} ${q.answer}`);
                        bulkOps.push({
                            insertOne: {
                                document: {
                                    question: q.question,
                                    answer: q.answer,
                                    embedding,
                                    category: 'Automated RFP',
                                    source: 'rfp_upload',
                                    createdBy: req.user.id,
                                    createdAt: new Date()
                                }
                            }
                        });
                        savedToLibraryCount++;
                    } catch (err) {
                        console.error('Embedding generation failed for question:', q.question);
                    }
                }
            }

            if (bulkOps.length > 0) {
                await QAPair.bulkWrite(bulkOps);
            }
        }

        res.status(201).json({ 
            message: "RFP processed successfully",
            project, 
            totalQuestions: results.questions.length,
            savedToLibrary: savedToLibraryCount
        });
    } catch (error) {
        console.error('Automated RFP route failed:', error);
        res.status(500).json({ message: 'Failed to process RFP file', error: error.message });
    }
});

/**
 * PUT /api/projects/:id
 * Update project details
 */
router.put('/:id', protect, async (req, res) => {
    try {
        const updateData = req.body;
        const project = await Project.findOneAndUpdate(
            { _id: req.params.id, members: req.user.id },
            updateData,
            { new: true }
        );

        if (!project) return res.status(404).json({ message: 'Project not found' });

        res.status(200).json(project);
    } catch (error) {
        res.status(500).json({ message: 'Project update failed', error: error.message });
    }
});

/**
 * GET /api/projects
 * List all projects the user is a member of with stats
 */
router.get('/', protect, async (req, res) => {
    try {
        const projects = await Project.find({ members: req.user.id })
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });

        // Calculate stats for each project
        const projectsWithStats = await Promise.all(projects.map(async (p) => {
            const questions = await ProjectQuestion.find({ projectId: p._id });
            const total = questions.length;
            const answered = questions.filter(q => q.status === 'COMPLETED').length;
            
            return {
                ...p.toObject(),
                questionCount: total,
                answeredCount: answered
            };
        }));

        res.status(200).json(projectsWithStats);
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

        const total = questions.length;
        const answered = questions.filter(q => q.status === 'COMPLETED').length;

        const projectData = {
            ...project.toObject(),
            questionCount: total,
            answeredCount: answered
        };

        res.status(200).json({ project: projectData, questions });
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

/**
 * PUT /api/projects/questions/:questionId
 * Update a project question and optionally sync to Content Library
 */
router.put('/questions/:questionId', protect, async (req, res) => {
    try {
        const { refinedAnswer, status, saveToLibrary } = req.body;
        const { questionId } = req.params;

        const question = await ProjectQuestion.findById(questionId);
        if (!question) return res.status(404).json({ message: 'Question not found' });

        // 1. Update the project question
        if (refinedAnswer !== undefined) {
            question.refinedAnswer = refinedAnswer;
            question.words = refinedAnswer.split(/\s+/).filter(w => w.length > 0).length;
            question.chars = refinedAnswer.length;
        }
        if (status) question.status = status;
        
        await question.save();

        // 2. Synchronize to Content Library if requested
        if (saveToLibrary) {
            const answerToSave = refinedAnswer || question.answer;
            
            // Generate embedding for combined question + answer
            const embedding = await generateEmbedding(`${question.question} ${answerToSave}`);

            // Check if this question already exists in library for this user
            let qaPair = await QAPair.findOne({ 
                question: question.question,
                createdBy: req.user.id
            });

            if (qaPair) {
                qaPair.answer = answerToSave;
                qaPair.embedding = embedding;
                await qaPair.save();
            } else {
                qaPair = new QAPair({
                    question: question.question,
                    answer: answerToSave,
                    embedding,
                    createdBy: req.user.id,
                    category: 'From Project',
                    source: 'project_edit'
                });
                await qaPair.save();
            }
        }

        res.status(200).json(question);
    } catch (error) {
        console.error('Update question failed:', error);
        res.status(500).json({ message: 'Failed to update question', error: error.message });
    }
});

/**
 * GET /api/projects/:id/export
 * Generate a ZIP file with responses Excel and project documents
 */
router.get('/:id/export', protect, async (req, res) => {
    try {
        const archiver = require('archiver');
        const XLSX = require('xlsx');
        const fs = require('fs-extra');

        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const questions = await ProjectQuestion.find({ projectId: project._id });

        // 1. Create Excel file
        const wb = XLSX.utils.book_new();
        const data = questions.map((q, idx) => ({
            '#': idx + 1,
            'Section': q.section,
            'Question': q.question,
            'Answer': q.refinedAnswer || q.answer,
            'Status': q.status
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(wb, ws, "Responses");
        const excelBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

        // 2. Set headers for ZIP download
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${project.name.replace(/\s+/g, '_')}_export.zip"`);

        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(res);

        // Add Excel to ZIP
        archive.append(excelBuffer, { name: 'responses.xlsx' });

        // 3. Add original RFP document to ZIP if exists
        if (project.rfpFile && await fs.pathExists(project.rfpFile)) {
            const fileName = path.basename(project.rfpFile);
            archive.file(project.rfpFile, { name: `documents/${fileName}` });
        }

        await archive.finalize();
    } catch (error) {
        console.error('Export failed:', error);
        if (!res.headersSent) {
            res.status(500).json({ message: 'Export failed', error: error.message });
        }
    }
});

module.exports = router;
