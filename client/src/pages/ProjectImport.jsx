import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
    getProjectDetail,
    uploadProjectDocument,
    analyzeProjectDocument,
    importProjectDocument,
    updateProject,
} from '../services/projectApi';
import './ProjectImport.css';

/* ──────────────────────────────────────────────────────────────────────────
 * Post-Upload Survey View (a.k.a. Project Import)
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Tag model
 * ---------
 * The classifier produces a default `role` for every row (H/S/Q/A/D/I) and a
 * `kind` for every column (index/section/question/answer/description/unknown).
 *
 * On top of that the user can override individual *cells* via the categorize
 * overlay. Cell-level overrides live in `analysis.sheets[i].overrides`, a
 * `{ "rowIdx:colIdx": tagCode }` map, which keeps the original analysis
 * payload immutable and makes recomputing counts deterministic.
 *
 * Supported tag codes (matches the screenshot's overlay):
 *   H  Header        (row-level)         shortcut: Alt+H
 *   S  Section       (cell)              shortcut: Alt+S
 *   Q  Question      (cell)              shortcut: Alt+Q
 *   A  Answer        (cell)              shortcut: Alt+A
 *   D  Description   (cell)              shortcut: Alt+D
 *   L  Label         (cell)              shortcut: Alt+L
 *   T  Tags          (cell)              shortcut: Alt+T
 *   SN Section No    (cell)              shortcut: Alt+N
 *   QN Question No   (cell)              shortcut: Alt+B
 *   I  Ignore Row    (row-level)         shortcut: Alt+I
 * ────────────────────────────────────────────────────────────────────────── */

// Order matters — drives both the visual grid and Alt-key dispatch.
const TAG_DEFINITIONS = [
    { code: 'H',  label: 'Header',       shortcut: 'Alt-H',  scope: 'row',  altKey: 'h' },
    { code: 'S',  label: 'Section',      shortcut: 'Alt-S',  scope: 'cell', altKey: 's' },
    { code: 'Q',  label: 'Question',     shortcut: 'Alt-Q',  scope: 'cell', altKey: 'q' },
    { code: 'A',  label: 'Answer',       shortcut: 'Alt-A',  scope: 'cell', altKey: 'a' },
    { code: 'D',  label: 'Description',  shortcut: 'Alt-D',  scope: 'cell', altKey: 'd' },
    { code: 'L',  label: 'Label',        shortcut: 'Alt-L',  scope: 'cell', altKey: 'l' },
    { code: 'T',  label: 'Tags',         shortcut: 'Alt-T',  scope: 'cell', altKey: 't' },
    { code: 'SN', label: 'Section No',   shortcut: 'Alt-N',  scope: 'cell', altKey: 'n' },
    { code: 'QN', label: 'Question No',  shortcut: 'Alt-B',  scope: 'cell', altKey: 'b' },
    { code: 'I',  label: 'Ignore Row',   shortcut: 'Alt-I',  scope: 'row',  altKey: 'i' },
];

const TAG_BY_CODE = TAG_DEFINITIONS.reduce((acc, t) => { acc[t.code] = t; return acc; }, {});
const TAG_BY_ALT_KEY = TAG_DEFINITIONS.reduce((acc, t) => { acc[t.altKey] = t.code; return acc; }, {});

// Map column kind → default cell tag code (when no override is set).
const COL_KIND_TO_TAG = {
    section: 'S',
    question: 'Q',
    answer: 'A',
    description: 'D',
    index: 'SN',
};

const KEY = (rowIdx, colIdx) => `${rowIdx}:${colIdx}`;

/**
 * Capture an immutable snapshot of every sheet's original auto-detected state
 * so the "Clear Sheet" action can restore it. We deep-clone what we need so
 * later mutations to `analysis` cannot corrupt the snapshot.
 */
function attachOriginalSnapshots(analysis) {
    if (!analysis?.sheets) return;
    for (const s of analysis.sheets) {
        if (s._originalSnapshot) continue; // already captured
        s._originalSnapshot = {
            rowRoles: s.rows.map((r) => r.role),
            colKinds: s.columns.map((c) => c.kind),
            colRoles: s.columns.map((c) => c.role || null),
        };
    }
}

const ProjectImport = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const fileInputRef = useRef(null);
    const overlayRef = useRef(null);

    // ── data state ─────────────────────────────────────────────────────────
    const [project, setProject] = useState(null);
    const [loading, setLoading] = useState(true);

    // ── wizard state ───────────────────────────────────────────────────────
    const [importStarted, setImportStarted] = useState(false);
    const [showReviewGrid, setShowReviewGrid] = useState(false);
    const [showSuccessToast, setShowSuccessToast] = useState(false);
    const [showAutoIdToast, setShowAutoIdToast] = useState(false);
    const [step1, setStep1] = useState('pending');
    const [step2, setStep2] = useState('pending');
    const [step3, setStep3] = useState('pending');
    const [stepError, setStepError] = useState(null);
    const [fileInfo, setFileInfo] = useState({
        fileName: '',
        fileType: '',
        sheetCount: 0,
        filePath: '',
    });

    // ── grid state ─────────────────────────────────────────────────────────
    const [analysis, setAnalysis] = useState(null);
    const [activeSheetIdx, setActiveSheetIdx] = useState(0);
    const [searchTerm, setSearchTerm] = useState('');
    const [importing, setImporting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [savedAt, setSavedAt] = useState(null);

    // overlay anchored to a specific (rowIdx, colIdx) cell
    const [catOverlay, setCatOverlay] = useState({
        show: false,
        x: 0,
        y: 0,
        rowIdx: -1,
        colIdx: -1,
    });

    const passedFile = location.state?.file;

    useEffect(() => { fetchProject(); }, [id]);

    useEffect(() => {
        if (passedFile && project && !importStarted) startImport(passedFile);
    }, [passedFile, project]);

    const fetchProject = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            if (data.project?.importDraft?.analysis) {
                hydrateFromDraft(data.project.importDraft, data.project.rfpFile);
            }
        } catch (err) {
            console.error('Failed to fetch project:', err);
        } finally {
            setLoading(false);
        }
    };

    const hydrateFromDraft = (draft, rfpFile) => {
        const a = draft.analysis;
        // Ensure each sheet has an overrides map even if older drafts didn't store one
        a.sheets.forEach((s) => { if (!s.overrides) s.overrides = {}; });
        attachOriginalSnapshots(a);
        setAnalysis(a);
        setFileInfo({
            fileName: draft.fileName || '',
            fileType: a.fileType || '',
            sheetCount: a.totalSheets || 0,
            filePath: rfpFile || '',
        });
        setImportStarted(true);
        setShowReviewGrid(true);
        setStep1('complete'); setStep2('complete'); setStep3('complete');
    };

    /* ─── Wizard pipeline ─────────────────────────────────────────────── */

    const startImport = async (file) => {
        setImportStarted(true);
        setStepError(null);
        setFileInfo({ fileName: file.name, fileType: '', sheetCount: 0, filePath: '' });

        setStep1('loading');
        let uploaded;
        try {
            uploaded = await uploadProjectDocument(id, file);
            setStep1('complete');
            setFileInfo((prev) => ({
                ...prev,
                fileType: uploaded.fileType,
                sheetCount: uploaded.sheetCount,
                filePath: uploaded.filePath,
            }));
        } catch (err) {
            console.error('Upload failed:', err);
            setStep1('error');
            setStepError(err?.response?.data?.message || 'File upload failed');
            return;
        }

        setStep2('loading');
        try {
            const basic = await analyzeProjectDocument(id, uploaded.filePath, 'basic');
            setFileInfo((prev) => ({ ...prev, fileType: basic.fileType, sheetCount: basic.totalSheets }));
            setStep2('complete');
        } catch (err) {
            console.error('Basic analysis failed:', err);
            setStep2('error');
            setStepError(
                err?.response?.data?.message ||
                'Could not analyze the document structure. Try an .xlsx, .xls or .csv file.'
            );
            return;
        }

        setStep3('loading');
        try {
            const full = await analyzeProjectDocument(id, uploaded.filePath, 'full');
            full.sheets.forEach((s) => { if (!s.overrides) s.overrides = {}; });
            attachOriginalSnapshots(full);
            setAnalysis(full);
            setStep3('complete');
            setShowAutoIdToast(true);
            setTimeout(() => setShowAutoIdToast(false), 6000);
        } catch (err) {
            console.error('Full analysis failed:', err);
            setStep3('error');
            setStepError(err?.response?.data?.message || 'File Mapping Agent could not configure the file.');
        }
    };

    const retryImport = async () => {
        setStep1('pending'); setStep2('pending'); setStep3('pending');
        setStepError(null); setAnalysis(null);
        if (passedFile) await startImport(passedFile);
        else if (fileInputRef.current?.files?.[0]) await startImport(fileInputRef.current.files[0]);
    };

    const handleFileSelect = () => fileInputRef.current?.click();
    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) startImport(file);
    };

    /* ─── Tag resolution & mutation ───────────────────────────────────── */

    /**
     * Single source of truth for what tag a (row, col) cell currently has.
     * Override map > row-level role (H / I) > column-default tag.
     */
    const getCellTag = useCallback((sheet, row, colIdx) => {
        if (!sheet || !row) return null;
        const override = sheet.overrides?.[KEY(row.index, colIdx)];
        if (override) return override;
        if (row.role === 'H') return 'H';
        if (row.role === 'I') return 'I';
        const v = row.cells[colIdx];
        const hasValue = v !== undefined && v !== null && String(v).trim() !== '';
        if (!hasValue) return null;
        const col = sheet.columns[colIdx];
        return col ? COL_KIND_TO_TAG[col.kind] || null : null;
    }, []);

    /**
     * Apply a tag chosen from the overlay or a keyboard shortcut.
     *  - Row-scoped tags (H, I) update row.role and clear any overrides on that row.
     *  - Cell-scoped tags update the overrides map for that single cell.
     */
    const applyTag = useCallback((tagCode, rowIdx, colIdx) => {
        const def = TAG_BY_CODE[tagCode];
        if (!def || !analysis) return;

        setAnalysis((prev) => {
            const next = structuredClone(prev);
            const sheet = next.sheets[activeSheetIdx];
            const target = sheet.rows.find((r) => r.index === rowIdx);
            if (!target) return prev;

            if (def.scope === 'row') {
                target.role = tagCode === 'H' ? 'H' : 'I';
                target.confidence = 1;
                target.source = 'user';
                // wipe any cell-level overrides on this row
                Object.keys(sheet.overrides).forEach((k) => {
                    if (k.startsWith(`${rowIdx}:`)) delete sheet.overrides[k];
                });
            } else {
                if (colIdx < 0) return prev;
                sheet.overrides[KEY(rowIdx, colIdx)] = tagCode;
                // If the row was previously marked H or I, lifting the cell back to a
                // content tag implies the row is no longer header / ignored.
                if (target.role === 'H' || target.role === 'I') {
                    target.role = tagCode === 'A' ? 'A' : 'Q';
                    target.source = 'user';
                }
            }

            recomputeSheetStats(sheet);
            next.totalQuestions = next.sheets.reduce((s, x) => s + x.questionCount, 0);
            next.totalSections  = next.sheets.reduce((s, x) => s + x.sectionCount, 0);
            return next;
        });

        setCatOverlay({ show: false, x: 0, y: 0, rowIdx: -1, colIdx: -1 });
    }, [activeSheetIdx, analysis]);

    /**
     * Recomputes sectionCount, questionCount, headerCount, ignoredCount, etc.
     * Reads effective tags via getCellTag() so overrides are honoured.
     */
    function recomputeSheetStats(sheet) {
        let headerCount = 0, ignoredCount = 0, descriptionCount = 0;
        let questionCellCount = 0;
        const distinctSections = new Set();
        let lastSec = '';

        for (const r of sheet.rows) {
            if (r.role === 'H') { headerCount++; continue; }
            if (r.role === 'I') { ignoredCount++; continue; }

            // Walk this row's cells to harvest section/question/description tags.
            for (let c = 0; c < sheet.columns.length; c++) {
                const tag = getCellTagPure(sheet, r, c);
                if (tag === 'Q') questionCellCount++;
                if (tag === 'D') descriptionCount++;
                if (tag === 'S') {
                    const v = String(r.cells[c] ?? '').trim();
                    if (v && v !== lastSec) {
                        lastSec = v;
                        distinctSections.add(v);
                    }
                }
            }
        }

        sheet.sectionCount = distinctSections.size;
        sheet.questionCount = questionCellCount;
        sheet.headerCount = headerCount;
        sheet.descriptionCount = descriptionCount;
        sheet.ignoredCount = ignoredCount;
    }

    // Pure version of getCellTag (no React closure needed) — used inside recompute.
    function getCellTagPure(sheet, row, colIdx) {
        const override = sheet.overrides?.[KEY(row.index, colIdx)];
        if (override) return override;
        if (row.role === 'H') return 'H';
        if (row.role === 'I') return 'I';
        const v = row.cells[colIdx];
        const hasValue = v !== undefined && v !== null && String(v).trim() !== '';
        if (!hasValue) return null;
        const col = sheet.columns[colIdx];
        return col ? COL_KIND_TO_TAG[col.kind] || null : null;
    }

    /* ─── Overlay control ─────────────────────────────────────────────── */

    const openOverlay = (e, rowIdx, colIdx) => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        const overlayWidth = 360;
        const x = Math.min(rect.left, window.innerWidth - overlayWidth - 16);
        const y = rect.bottom + window.scrollY + 4;
        setCatOverlay({ show: true, x, y, rowIdx, colIdx });
    };

    const closeOverlay = useCallback(() => {
        setCatOverlay((s) => (s.show ? { show: false, x: 0, y: 0, rowIdx: -1, colIdx: -1 } : s));
    }, []);

    // Outside click dismisses overlay
    useEffect(() => {
        if (!catOverlay.show) return;
        const handler = (ev) => {
            if (overlayRef.current && !overlayRef.current.contains(ev.target)) closeOverlay();
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [catOverlay.show, closeOverlay]);

    // Keyboard shortcuts: Alt+<key> applies the tag to the currently focused
    // overlay's anchor cell. Escape closes the overlay.
    useEffect(() => {
        const handler = (ev) => {
            if (ev.key === 'Escape' && catOverlay.show) {
                closeOverlay();
                return;
            }
            if (!ev.altKey || !catOverlay.show) return;
            const key = ev.key.toLowerCase();
            const tagCode = TAG_BY_ALT_KEY[key];
            if (!tagCode) return;
            ev.preventDefault();
            applyTag(tagCode, catOverlay.rowIdx, catOverlay.colIdx);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [catOverlay, applyTag, closeOverlay]);

    /* ─── Column-level role cycle (still works) ───────────────────────── */
    const handleColumnRoleClick = (colIdx, ev) => {
        ev.stopPropagation();
        if (!analysis) return;
        const order = ['unknown', 'index', 'section', 'question', 'answer', 'description'];
        setAnalysis((prev) => {
            const next = structuredClone(prev);
            const sheet = next.sheets[activeSheetIdx];
            const col = sheet.columns[colIdx];
            const cur = order.indexOf(col.kind);
            const newKind = order[(cur + 1) % order.length];
            col.kind = newKind;
            const map = { section: 'S', question: 'Q', answer: 'A', description: 'D', index: 'SN' };
            col.role = map[newKind] || null;
            col.confidence = 1;
            col.source = 'user';
            recomputeSheetStats(sheet);
            next.totalQuestions = next.sheets.reduce((s, x) => s + x.questionCount, 0);
            next.totalSections  = next.sheets.reduce((s, x) => s + x.sectionCount, 0);
            return next;
        });
    };

    /* ─── Save draft (persists overrides + role changes to importDraft) ─ */

    const handleSaveDraft = useCallback(async () => {
        if (!analysis || saving) return;
        setSaving(true);
        try {
            // Persist the user-edited analysis (overrides + row roles + column kinds)
            // to the project's importDraft field via the existing PUT /:id endpoint
            // so a refresh re-hydrates the grid exactly where the user left off.
            await updateProject(id, {
                importDraft: { fileName: fileInfo.fileName, analysis, savedAt: new Date() },
            });
            setSavedAt(new Date());
        } catch (err) {
            console.error('Save draft failed:', err);
            alert(err?.response?.data?.message || 'Could not save changes.');
        } finally {
            setSaving(false);
        }
    }, [analysis, fileInfo.fileName, id, saving]);

    /* ─── Clear sheet ──────────────────────────────────────────────────
     * Wipes ALL classification (AI-detected + user-applied) from the active
     * sheet so the data is preserved but no S/Q/A/D/H/I badges are shown.
     * The user can then re-tag from a blank slate. Other sheets are untouched.
     * The original snapshot is preserved in case we add a "Reset to AI
     * suggestions" feature later.
     */

    const handleClearSheet = useCallback(() => {
        if (!analysis) return;
        const sheet = analysis.sheets[activeSheetIdx];
        if (!sheet) return;

        // Count what is currently classified (anything that produces a visible badge).
        const dataRowCount = sheet.rows.filter((r) => r.index !== sheet.headerRowIndex).length;
        const overrideCount = Object.keys(sheet.overrides || {}).length;
        const taggedColCount = sheet.columns.filter((c) => c.role || (c.kind && c.kind !== 'unknown')).length;

        if (dataRowCount === 0 && overrideCount === 0 && taggedColCount === 0) {
            // Genuinely empty sheet — nothing to clear. Quietly bail.
            return;
        }

        const ok = window.confirm(
            `Clear all tagging on "${sheet.name}"?\n\n` +
            `This will remove every classification (Header, Section, Question, Answer, Description) ` +
            `from this sheet so you can re-tag the rows manually. The data itself is preserved, and ` +
            `other sheets are not affected.`
        );
        if (!ok) return;

        setAnalysis((prev) => {
            const next = structuredClone(prev);
            const s = next.sheets[activeSheetIdx];
            // Clear every data row's role to null so the row renders as a plain,
            // un-classified row (no badges, no role-coloured background). The
            // header row keeps its role so the column header bar stays visible.
            s.rows.forEach((r) => {
                if (r.index === s.headerRowIndex) return;
                r.role = null;
                r.source = 'cleared';
                r.confidence = 1;
            });
            // Wipe column-derived tagging — kind 'unknown' makes getCellTag()
            // return null which suppresses every badge.
            s.columns.forEach((c) => {
                c.kind = 'unknown';
                c.role = null;
                c.source = 'cleared';
            });
            // Wipe per-cell overrides.
            s.overrides = {};
            recomputeSheetStats(s);
            next.totalQuestions = next.sheets.reduce((acc, x) => acc + x.questionCount, 0);
            next.totalSections  = next.sheets.reduce((acc, x) => acc + x.sectionCount, 0);
            return next;
        });
        // Persisted draft is now stale.
        setSavedAt(null);
    }, [analysis, activeSheetIdx]);

    /* ─── Final import ────────────────────────────────────────────────── */

    const handleFinalImport = async () => {
        if (!analysis || importing) return;
        setImporting(true);
        try {
            await importProjectDocument(id, {
                fileName: fileInfo.fileName,
                sheets: analysis.sheets.map((s) => ({
                    name: s.name,
                    columns: s.columns.map((c) => ({ index: c.index, kind: c.kind, role: c.role })),
                    // Project effective tags down to row roles before sending so the
                    // backend can keep using its existing role-based persistence path.
                    rows: s.rows.map((r) => {
                        const effective = s.columns.map((_, c) => getCellTagPure(s, r, c));
                        let role = r.role;
                        if (effective.includes('Q')) role = 'Q';
                        else if (effective.includes('S') && !effective.includes('Q')) role = 'S';
                        else if (effective.includes('D') && !effective.includes('Q')) role = 'D';
                        return { role, cells: r.cells };
                    }),
                })),
            });
            setShowSuccessToast(true);
            setTimeout(() => navigate(`/projects/${id}/sections?created=true`), 1500);
        } catch (err) {
            console.error('Final import failed:', err);
            alert(err?.response?.data?.message || 'Failed to import the survey.');
        } finally {
            setImporting(false);
        }
    };

    /* ─── Derived view data ───────────────────────────────────────────── */

    const activeSheet = analysis?.sheets?.[activeSheetIdx] || null;

    const filteredRows = useMemo(() => {
        if (!activeSheet) return [];
        if (!searchTerm.trim()) return activeSheet.rows;
        const q = searchTerm.toLowerCase();
        return activeSheet.rows.filter((r) => r.cells.some((c) => String(c).toLowerCase().includes(q)));
    }, [activeSheet, searchTerm]);

    const allComplete = step1 === 'complete' && step2 === 'complete' && step3 === 'complete';
    const anyError = step1 === 'error' || step2 === 'error' || step3 === 'error';

    if (loading) return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;

    return (
        <div className="import-page">
            <div className="import-sidebar">
                <div className="import-sidebar-logo">
                    <svg viewBox="0 0 32 32" fill="none" width="24" height="24">
                        <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                        <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                    </svg>
                </div>
                {['📄', '📁', '📤', '📊', '👥', '📋', '🔄', '⚙️'].map((icon, i) => (
                    <div key={i} className={`import-sidebar-icon ${i === 1 ? 'active' : ''}`}>{icon}</div>
                ))}
            </div>

            <div className="import-main">
                <header className="import-header">
                    <div className="import-header-top">
                        <div className="import-header-left">
                            <div className="import-logo">
                                <svg viewBox="0 0 32 32" fill="none" width="28" height="28">
                                    <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                                    <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                                </svg>
                            </div>
                            <div className="import-breadcrumb">
                                <div className="import-bc-path">
                                    <span onClick={() => navigate('/projects')}>Projects</span>
                                    <span className="import-bc-separator">/</span>
                                    <span onClick={() => navigate(`/projects/${id}/sections`)}>Sections</span>
                                    <span className="import-bc-separator">/</span>
                                    <span>{project?.name || 'Project'}</span>
                                </div>
                                <h1 className="import-doc-title">{fileInfo.fileName || 'Upload Document'}</h1>
                            </div>
                        </div>
                        <div className="import-header-right">
                            {showReviewGrid && (
                                <div className="import-search-pill">
                                    <span>🔍</span>
                                    <input
                                        type="text"
                                        placeholder="Search by Keyword"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                    />
                                </div>
                            )}
                            {fileInfo.fileName && (
                                <div className="import-status-row">
                                    <span className="import-doc-name-bar">{fileInfo.fileName}</span>
                                    <span className="import-draft-badge">Draft</span>
                                    <button className="import-dots-menu">⋮</button>
                                </div>
                            )}
                            <span className="import-badge-ask">✦ Ask</span>
                            <div className="import-header-avatar">
                                {user?.email?.[0]?.toUpperCase() || 'A'}
                                {user?.email?.[1]?.toUpperCase() || 'S'}
                            </div>
                        </div>
                    </div>
                </header>

                <div className="import-content" style={showReviewGrid ? { maxWidth: '100%', padding: 16 } : {}}>
                    {!importStarted ? (
                        <div className="import-card import-empty-card">
                            <h3>Upload a Document</h3>
                            <p className="import-empty-help">
                                Choose an Excel (.xlsx / .xls) or CSV file to extract sections and questions automatically.
                            </p>
                            <button className="import-btn-review" onClick={handleFileSelect} style={{ maxWidth: 220, marginTop: 20 }}>
                                Choose File
                            </button>
                            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
                        </div>
                    ) : !showReviewGrid ? (
                        <div className="import-card">
                            <div className="import-card-header">
                                <div className="import-card-icon-box">
                                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#76bc21" strokeWidth="2">
                                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                        <polyline points="14 2 14 8 20 8" />
                                    </svg>
                                </div>
                                <div>
                                    <h2 className="import-card-title">Importing</h2>
                                    <p className="import-card-filename">{shortFileName(fileInfo.fileName)}</p>
                                </div>
                            </div>

                            <div className="import-steps">
                                <Step label="File Upload Complete"
                                      desc="Your file has been uploaded successfully"
                                      status={step1} />
                                <Step label="Analysis Complete"
                                      desc="Your file has been analyzed successfully"
                                      status={step2}
                                      sub={fileInfo.fileType} />
                                <Step label="File Mapping Agent completed configuration"
                                      desc="Your file has been configured successfully"
                                      status={step3}
                                      extra={step3 === 'complete' && fileInfo.sheetCount > 0
                                          ? `${fileInfo.sheetCount} Total Sheet${fileInfo.sheetCount > 1 ? 's' : ''}`
                                          : null} />
                            </div>

                            {anyError && (
                                <div className="import-error-pill">
                                    <span>⚠ {stepError}</span>
                                    <button onClick={retryImport}>Retry</button>
                                </div>
                            )}

                            {allComplete && (
                                <button className="import-btn-review" onClick={() => setShowReviewGrid(true)}>
                                    Review and Import
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="import-review-container">
                            <div className="review-toolbar">
                                <div className="review-toolbar-left">
                                    <button className="btn-icon-tool" title="Menu">☰</button>
                                    <button className="btn-icon-tool" title="Undo">↩</button>
                                    <button className="btn-icon-tool" title="Redo">↪</button>
                                    <button className="btn-icon-tool" title="Filters">🎛️</button>
                                    <button className="btn-icon-tool" title="Quick Action">⚡</button>
                                </div>
                                <div className="review-toolbar-right">
                                    {activeSheet && (
                                        <>
                                            <span className="count-pill S">
                                                <span className="count-bullet">S</span>
                                                {String(activeSheet.sectionCount).padStart(2, '0')}
                                            </span>
                                            <span className="count-pill Q">
                                                <span className="count-bullet">Q</span>
                                                {String(activeSheet.questionCount).padStart(2, '0')}
                                            </span>
                                            <span className="count-pill H">
                                                <span className="count-bullet">H</span>
                                                {String(activeSheet.headerCount).padStart(2, '0')}
                                            </span>
                                        </>
                                    )}
                                    <button
                                        className="btn-link-tool"
                                        onClick={handleClearSheet}
                                        title="Remove every classification from this sheet so you can re-tag from scratch"
                                    >
                                        Clear Sheet
                                    </button>
                                    <button
                                        className="btn-secondary-tool"
                                        onClick={handleSaveDraft}
                                        disabled={saving}
                                        title={savedAt ? `Last saved ${savedAt.toLocaleTimeString()}` : 'Save current tagging'}
                                    >
                                        {saving ? 'Saving…' : (savedAt ? 'Saved ✓' : 'Save')}
                                    </button>
                                    <button className="import-btn-review"
                                            style={{ width: 'auto', padding: '8px 24px' }}
                                            onClick={handleFinalImport}
                                            disabled={importing}>
                                        {importing ? 'Importing…' : 'Import'}
                                    </button>
                                </div>
                            </div>

                            <div className="review-grid-wrapper" onClick={closeOverlay}>
                                {!activeSheet ? (
                                    <div className="empty-grid-state">
                                        <p>Could not load the analyzed sheet.</p>
                                        <button onClick={retryImport}>Re-run analysis</button>
                                    </div>
                                ) : activeSheet.rows.length === 0 ? (
                                    <div className="empty-grid-state">
                                        <p>This sheet appears to be empty.</p>
                                    </div>
                                ) : (
                                    <table className="review-table">
                                        <thead>
                                            <tr className="col-letter-row">
                                                <th style={{ width: 32 }}></th>
                                                {activeSheet.columns.map((col) => (
                                                    <th key={col.index}>
                                                        <div className="col-letter-cell">
                                                            <span>{col.letter}</span>
                                                            {col.role && (
                                                                <span className={`col-role-pill ${col.role}`}
                                                                      title={`${TAG_BY_CODE[col.role]?.label || col.role} column · click to change`}
                                                                      onClick={(e) => handleColumnRoleClick(col.index, e)}>
                                                                    {col.role}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </th>
                                                ))}
                                            </tr>
                                            {activeSheet.headerRowIndex >= 0 && (
                                                <tr className="col-header-row">
                                                    <th><span className="header-marker">H</span></th>
                                                    {activeSheet.columns.map((col) => (
                                                        <th key={col.index}>{col.header}</th>
                                                    ))}
                                                </tr>
                                            )}
                                        </thead>
                                        <tbody>
                                            {filteredRows
                                                .filter((r) => r.index !== activeSheet.headerRowIndex)
                                                .map((row) => (
                                                    <tr key={row.index} className={`review-row role-${row.role}`}>
                                                        <td className="row-num" onClick={(e) => e.stopPropagation()}>
                                                            {row.index + 1}
                                                        </td>
                                                        {activeSheet.columns.map((col) => {
                                                            const v = row.cells[col.index];
                                                            const hasValue = v !== undefined && v !== null && String(v).trim() !== '';
                                                            const tag = getCellTag(activeSheet, row, col.index);
                                                            const isAnchor =
                                                                catOverlay.show &&
                                                                catOverlay.rowIdx === row.index &&
                                                                catOverlay.colIdx === col.index;
                                                            return (
                                                                <td key={col.index}
                                                                    onClick={(e) => openOverlay(e, row.index, col.index)}
                                                                    className={`cell ${isAnchor ? 'is-anchor' : ''}`}>
                                                                    {tag && (tag !== 'I') && hasValue && (
                                                                        <span className={`tag-badge ${tag}`}>{tag}</span>
                                                                    )}
                                                                    {hasValue ? String(v) : ''}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            {filteredRows.length === 0 && (
                                                <tr>
                                                    <td colSpan={activeSheet.columns.length + 1}>
                                                        <div className="empty-grid-state inline">
                                                            <p>No rows match “{searchTerm}”.</p>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                )}

                                {catOverlay.show && (
                                    <div ref={overlayRef}
                                         className="cat-overlay"
                                         style={{ left: catOverlay.x, top: catOverlay.y }}
                                         onClick={(e) => e.stopPropagation()}>
                                        <div className="cat-grid">
                                            {TAG_DEFINITIONS.filter((t) => t.code !== 'I').map((tag) => (
                                                <button key={tag.code}
                                                        type="button"
                                                        className="cat-option"
                                                        onClick={() => applyTag(tag.code, catOverlay.rowIdx, catOverlay.colIdx)}>
                                                    <div className={`cat-option-icon ${tag.code}`}>{tag.code}</div>
                                                    <span className="cat-option-label">{tag.label}</span>
                                                    <span className="cat-option-shortcut">{tag.shortcut}</span>
                                                </button>
                                            ))}
                                            <button type="button"
                                                    className="cat-option ignore"
                                                    onClick={() => applyTag('I', catOverlay.rowIdx, catOverlay.colIdx)}>
                                                <div className="cat-option-icon I">I</div>
                                                <span className="cat-option-label">Ignore Row</span>
                                                <span className="cat-option-shortcut">Alt-I</span>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {analysis?.sheets?.length > 0 && (
                                <div className="sheet-tabs-bar">
                                    {analysis.sheets.map((s, idx) => (
                                        <button key={s.name}
                                                className={`sheet-tab ${idx === activeSheetIdx ? 'active' : ''}`}
                                                onClick={() => setActiveSheetIdx(idx)}>
                                            {s.name}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {!showReviewGrid && (
                <div className="import-avatars">
                    <Avatar name="Harsh Diwase" color="purple" initials="HD" />
                    <Avatar name="Ashish Kumar Singh" color="green" initials="AS" />
                </div>
            )}

            {showSuccessToast && (
                <div className="import-success-toast"><span>✓ Imported Successfully</span></div>
            )}

            {showAutoIdToast && analysis && (
                <div className="auto-id-toast">
                    <div className="auto-id-toast-content">
                        <div className="auto-id-toast-icon-circle">✓</div>
                        <div className="auto-id-toast-text">
                            <div className="auto-id-toast-title">Auto-identification complete</div>
                            <div className="auto-id-toast-desc">
                                {analysis.totalSheets}/{analysis.totalSheets} sheet(s) have been Auto-Identified.
                            </div>
                            <div className="auto-id-toast-sub">
                                Please review the markings and make necessary changes if required.
                            </div>
                        </div>
                    </div>
                    <button className="auto-id-toast-close" onClick={() => setShowAutoIdToast(false)}>✕</button>
                </div>
            )}
        </div>
    );
};

/* ─── helpers ─────────────────────────────────────────────────────────── */

function shortFileName(name) {
    if (!name) return '';
    if (name.length <= 28) return name;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
    const base = name.slice(0, name.length - ext.length);
    return `${base.slice(0, 6)}...${base.slice(-4)}${ext}`;
}

const Step = ({ label, desc, status, sub, extra }) => (
    <div className="import-step">
        <div className={`import-step-icon ${status}`}>
            {status === 'complete' ? '✓' : status === 'loading' ? <div className="import-spinner" /> : status === 'error' ? '!' : '○'}
        </div>
        <div className="import-step-body">
            <div className="import-step-title">{label}</div>
            <div className="import-step-desc">
                {sub && <span className="import-step-tag">{sub}</span>}
                {desc}
            </div>
            {extra && <div className="import-step-extra">{extra}</div>}
        </div>
    </div>
);

const Avatar = ({ name, color, initials }) => (
    <div className="import-avatar-item">
        <div className={`import-avatar-circle ${color}`}>{initials}</div>
        <span className="import-avatar-name">{name}</span>
    </div>
);

export default ProjectImport;
