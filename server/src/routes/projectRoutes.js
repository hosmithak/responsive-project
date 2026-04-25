const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Project = require('../models/Project');
const ProjectQuestion = require('../models/ProjectQuestion');
const User = require('../models/User');

const multer = require('multer');
const path = require('path');
const { processAutomatedRfp } = require('../services/automatedRfpService');
const { analyzeWorkbook } = require('../services/sheetClassifierService');
const { runQualityCheck } = require('../services/qualityCheckService');
const { getAnswer } = require('../services/answerService');
const { sleep } = require('../services/groqVisionService');
const QAPair = require('../models/QAPair');
const { generateEmbedding } = require('../services/embeddingService');

// How long to wait between sequential AI Draft questions. Groq's free tier
// allows ~30 requests/minute on the 70b text model — staying under that with
// a small safety margin avoids the rate-limiter altogether.
const AI_DRAFT_INTER_QUESTION_DELAY_MS = 1100;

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
 * POST /api/projects/:id/analyze-document
 * Run the structural classifier on the previously uploaded document and
 * return a per-sheet, per-row, per-column role map for the survey grid.
 *
 * Body: { filePath, stage?: 'basic' | 'full' }
 *   - 'basic' skips the LLM refinement (fast: used to drive the
 *     "Analysis Complete" step in the import wizard).
 *   - 'full'  runs the full pipeline including optional Groq refinement
 *     and is what the grid view consumes.
 */
router.post('/:id/analyze-document', protect, async (req, res) => {
    try {
        const { filePath, stage } = req.body || {};
        if (!filePath) return res.status(400).json({ message: 'filePath is required' });

        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        // Resolve relative paths against the server cwd (multer stores under uploads/)
        const resolved = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath);

        const ext = path.extname(resolved).toLowerCase();
        if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
            return res.status(400).json({
                message: 'Structural analysis is currently supported only for .xlsx, .xls and .csv files',
                fileType: ext.slice(1).toUpperCase() || 'UNKNOWN'
            });
        }

        const analysis = await analyzeWorkbook(resolved, { stage: stage === 'basic' ? 'basic' : 'full' });

        // Persist the latest analysis blob so a refresh does not lose progress
        if (stage !== 'basic') {
            project.importDraft = {
                fileName: path.basename(resolved),
                analysis,
                savedAt: new Date()
            };
            await project.save();
        }

        res.status(200).json(analysis);
    } catch (error) {
        console.error('Analyze document failed:', error);
        res.status(500).json({ message: 'Failed to analyze document', error: error.message });
    }
});

/**
 * POST /api/projects/:id/import-document
 * Persist the user-edited survey structure into ProjectQuestion records.
 *
 * Body shape:
 * {
 *   fileName: string,
 *   sheets: [
 *     {
 *       name: string,
 *       columns: [{ index, kind, role }],     // optional — used to grab answer cell
 *       rows:    [{ role, cells: [...] }]
 *     }
 *   ]
 * }
 */
router.post('/:id/import-document', protect, async (req, res) => {
    try {
        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const { sheets, fileName } = req.body || {};
        if (!Array.isArray(sheets) || sheets.length === 0) {
            return res.status(400).json({ message: 'sheets array is required' });
        }

        // We tag every inserted doc with sourceFile so the Sections page can
        // group sections under their parent file, and so re-imports of the
        // same file replace (rather than append to) the existing rows.
        const sourceFile = (fileName && String(fileName).trim()) || 'Imported Document';

        const docs = [];
        const sectionTally = new Set();

        for (const sheet of sheets) {
            const cols = Array.isArray(sheet.columns) ? sheet.columns : [];
            const questionColIdx = cols.find((c) => c.kind === 'question')?.index;
            const answerColIdx   = cols.find((c) => c.kind === 'answer')?.index;
            const sectionColIdx  = cols.find((c) => c.kind === 'section')?.index;
            const hasAnswerColumn = answerColIdx !== undefined;

            let currentSection = sheet.name || 'General';
            const rows = Array.isArray(sheet.rows) ? sheet.rows : [];

            for (const row of rows) {
                const cells = Array.isArray(row.cells) ? row.cells : [];
                const role = String(row.role || '').toUpperCase();

                // Refresh currentSection from the row's section column whenever
                // it carries fresh content (works for both 'S' rows and 'Q' rows
                // that also introduce a new section).
                if (sectionColIdx !== undefined) {
                    const v = cells[sectionColIdx];
                    if (v !== undefined && v !== null && String(v).trim() !== '') {
                        const name = String(v).trim();
                        if (name !== currentSection) currentSection = name;
                        sectionTally.add(currentSection);
                    }
                }

                if (role === 'S') {
                    if (sectionColIdx === undefined) {
                        const candidate = cells.find(
                            (c) => c !== undefined && c !== null && String(c).trim() !== ''
                        );
                        if (candidate) currentSection = String(candidate).trim();
                        sectionTally.add(currentSection);
                    }
                    continue;
                }

                if (role !== 'Q') continue;

                const questionText =
                    (questionColIdx !== undefined && cells[questionColIdx])
                        ? String(cells[questionColIdx]).trim()
                        : String(cells.find((c) => c !== undefined && c !== null && String(c).trim() !== '') || '').trim();

                if (!questionText) continue;

                const answerText = hasAnswerColumn && cells[answerColIdx]
                    ? String(cells[answerColIdx]).trim()
                    : '';

                // A question is "completed" only when the user has provided a real
                // answer. An empty cell in the Answer column does NOT count, and
                // sheets without an Answer column at all stay UNASSIGNED.
                const isCompleted = hasAnswerColumn && answerText.length > 0;

                docs.push({
                    projectId: project._id,
                    sourceFile,
                    section: currentSection,
                    question: questionText,
                    answer: answerText,
                    refinedAnswer: answerText,
                    status: isCompleted ? 'COMPLETED' : 'UNASSIGNED'
                });
                sectionTally.add(currentSection);
            }
        }

        if (docs.length === 0) {
            return res.status(400).json({ message: 'No questions found in the supplied sheets' });
        }

        // Re-imports of the SAME file should replace, not append. Clear any
        // previous questions tied to this sourceFile before inserting fresh ones.
        await ProjectQuestion.deleteMany({ projectId: project._id, sourceFile });

        const inserted = await ProjectQuestion.insertMany(docs);

        // Clear the cached draft so the next upload starts clean
        project.importDraft = null;
        if (fileName) project.rfpFile = project.rfpFile || fileName;
        await project.save();

        res.status(201).json({
            insertedQuestions: inserted.length,
            insertedSections: sectionTally.size,
            sourceFile
        });
    } catch (error) {
        console.error('Import document failed:', error);
        res.status(500).json({ message: 'Failed to import document', error: error.message });
    }
});

/**
 * POST /api/projects/:id/quality-check
 * Run a heuristic quality check on this project's questions and return any
 * issues found (missing answers, too short, placeholders, duplicates, etc.).
 *
 * Body (optional):
 *   { sectionKeys: ["fileName::sectionName", ...] }   — restrict the scan
 *                                                        to a subset of sections
 *
 * If the body is omitted, every question on the project is scanned.
 */
router.post('/:id/quality-check', protect, async (req, res) => {
    try {
        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const { sectionKeys } = req.body || {};

        let questions = await ProjectQuestion.find({ projectId: project._id }).lean();

        // Optional filter — keep only questions whose `${sourceFile}::${section}`
        // appears in the supplied list. We compare against `'General'` as the
        // fallback for legacy questions without a sourceFile.
        if (Array.isArray(sectionKeys) && sectionKeys.length > 0) {
            const wanted = new Set(sectionKeys);
            questions = questions.filter((q) => {
                const key = `${q.sourceFile || 'General'}::${q.section || 'General'}`;
                return wanted.has(key);
            });
        }

        const result = runQualityCheck(questions);

        res.status(200).json({
            scanned: questions.length,
            ...result
        });
    } catch (error) {
        console.error('Quality check failed:', error);
        res.status(500).json({ message: 'Quality check failed', error: error.message });
    }
});

/**
 * POST /api/projects/:id/ai-draft
 * Run AI Draft against the project's questions, optionally restricted to a
 * subset of `${file}::${section}` keys. Each question is sent through
 * answerService.getAnswer() which respects the supplied content-source filter.
 *
 * Body:
 *   {
 *     sectionKeys?: string[]                   // optional scope
 *     contentTypes?: ('qa_pairs'|'documents')[]   // default: both
 *     instructions?: string                    // currently logged for audit;
 *                                              // future: inject into prompt
 *     language?: string                        // default: 'English' — passed
 *                                              // through verbatim today,
 *                                              // hook for later i18n routing
 *   }
 *
 * Persists the produced answer back onto each ProjectQuestion as
 * `refinedAnswer` (and `status: COMPLETED` when an actual answer was produced).
 * Returns a summary of the run.
 */
router.post('/:id/ai-draft', protect, async (req, res) => {
    try {
        const project = await Project.findOne({ _id: req.params.id, members: req.user.id });
        if (!project) return res.status(404).json({ message: 'Project not found' });

        const {
            sectionKeys,
            contentTypes,
            instructions,
            language = 'English',
        } = req.body || {};

        // Resolve target questions
        let questions = await ProjectQuestion.find({ projectId: project._id });
        if (Array.isArray(sectionKeys) && sectionKeys.length > 0) {
            const wanted = new Set(sectionKeys);
            questions = questions.filter((q) => {
                const key = `${q.sourceFile || 'General'}::${q.section || 'General'}`;
                return wanted.has(key);
            });
        }

        if (questions.length === 0) {
            return res.status(400).json({ message: 'No questions match the supplied scope' });
        }

        const sources = Array.isArray(contentTypes) && contentTypes.length > 0
            ? contentTypes
            : ['qa_pairs', 'documents'];

        // Run getAnswer per question. Sequential + paced — avoids the Groq
        // free-tier rate limiter (≈30 RPM, ≈6k TPM on the 70b text model).
        // Each call is also bucketed into one of: generated / not_found /
        // rate_limited / error so the client can show an honest summary.
        const generated = [];
        const failed = [];

        const isRateLimitedAnswer = (answer) =>
            !!answer && /(rate.?limit|⚠️)/i.test(answer);
        const isEmptyAnswer = (answer) =>
            !answer || /^no relevant/i.test(answer) || /not found/i.test(answer);

        for (let i = 0; i < questions.length; i++) {
            const q = questions[i];

            // Pace the calls — only after the first one, so we don't artificially
            // delay short single-question runs.
            if (i > 0) await sleep(AI_DRAFT_INTER_QUESTION_DELAY_MS);

            let result;
            try {
                result = await getAnswer(q.question, req.user.id, 'both', { contentTypes: sources });
            } catch (err) {
                console.error(`[ai-draft] threw for question ${q._id}:`, err.message);
                failed.push({ questionId: String(q._id), reason: 'error', message: err.message });
                continue;
            }

            const answer = (result?.answer || '').trim();

            if (result?.source === 'error' || isRateLimitedAnswer(answer)) {
                failed.push({ questionId: String(q._id), reason: 'rate_limited' });
                continue;
            }

            if (isEmptyAnswer(answer)) {
                failed.push({ questionId: String(q._id), reason: 'no_match' });
                continue;
            }

            // Real answer — persist it
            q.refinedAnswer = answer;
            q.answer = q.answer || answer;
            q.confidence = result.confidence || 0;
            q.status = 'COMPLETED';
            q.source = result.source === 'qa_pair' ? 'content_library' : 'document';
            q.matchType = result.matchType || 'fallback';
            q.references = result.references || [];
            await q.save();

            generated.push({
                questionId: String(q._id),
                source: result.source,
                confidence: result.confidence,
            });
        }

        const rateLimitedCount = failed.filter((f) => f.reason === 'rate_limited').length;

        res.status(200).json({
            attempted: questions.length,
            generated: generated.length,
            failed: failed.length,
            rateLimited: rateLimitedCount,
            sources,
            language,
            instructions: instructions ? String(instructions).slice(0, 500) : null,
            results: generated,
            failures: failed,
        });
    } catch (error) {
        console.error('AI Draft failed:', error);
        res.status(500).json({ message: 'AI Draft failed', error: error.message });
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
