import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail, runProjectQualityCheck, runProjectAiDraft } from '../services/projectApi';
import './ProjectSections.css';

// Human-friendly labels for the issue codes returned by the quality-check API.
const QC_ISSUE_LABELS = {
    missing: 'Missing answer',
    too_short: 'Answer too short',
    too_long: 'Answer too long',
    placeholder: 'Placeholder text',
    duplicate: 'Duplicate answer',
    non_responsive: 'Non-responsive',
};

const ProjectSections = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const fileInputRef = useRef(null);

    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAiMenu, setShowAiMenu] = useState(false);

    // UI States
    const [aiModalStep, setAiModalStep] = useState(0);
    const [showSuccess, setShowSuccess] = useState(false);
    // Tracks which file groups are expanded in the sections table.
    const [expandedFiles, setExpandedFiles] = useState(() => new Set());
    // Selected sections, keyed by `${fileName}::${sectionName}` so the selection
    // survives re-imports / re-fetches and works across multiple files.
    const [selectedKeys, setSelectedKeys] = useState(() => new Set());

    const queryParams = new URLSearchParams(location.search);
    const isJustCreated = queryParams.get('created') === 'true';

    useEffect(() => {
        if (isJustCreated) {
            setShowSuccess(true);
            setTimeout(() => setShowSuccess(false), 5000);
        }
    }, [isJustCreated]);

    useEffect(() => {
        fetchData();
    }, [id]);

    const fetchData = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            setQuestions(data.questions || []);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    /** Build the key used in `selectedKeys` for a (file, section) pair. */
    const secKey = (fileName, sectionName) => `${fileName}::${sectionName}`;

    const handleGenerate = async () => {
        if (aiGenerating) return;
        // Build the contentTypes payload from the two checkable chips
        const contentTypes = [
            ...(aiUseQaPairs ? ['qa_pairs'] : []),
            ...(aiUseDocuments ? ['documents'] : []),
        ];
        if (contentTypes.length === 0) {
            setAiError('Pick at least one content type (Q&A Pairs or Documents).');
            return;
        }
        if (selectedKeys.size === 0) {
            setAiError('Pick at least one section.');
            return;
        }
        setAiError(null);
        setAiGenerating(true);
        try {
            const summary = await runProjectAiDraft(id, {
                sectionKeys: [...selectedKeys],
                contentTypes,
                instructions: aiInstructions.trim() || undefined,
                language: aiLanguage,
            });

            // If everything was rate-limited, keep the user on the modal so
            // they can retry once Groq's per-minute window resets, instead of
            // bouncing them to a Review screen that has no answers.
            if (summary && summary.attempted > 0 && summary.generated === 0 && summary.rateLimited > 0) {
                setAiError(
                    `Groq is rate-limiting us right now (${summary.rateLimited} of ${summary.attempted} questions hit the limit). ` +
                    `Wait ~60 seconds and try again.`
                );
                return;
            }

            // Refresh the questions list so the new answers + status updates show up,
            // then close the modal and forward to the AI review screen, passing the
            // selected section keys so the review page only shows those sections.
            await fetchData();
            setAiModalStep(0);
            navigate(`/projects/${id}/ai-review`, {
                state: { sectionKeys: [...selectedKeys] },
            });
        } catch (err) {
            console.error('AI Draft failed:', err);
            setAiError(err?.response?.data?.message || 'AI Draft failed. Please try again.');
        } finally {
            setAiGenerating(false);
        }
    };

    const handleUploadClick = () => {
        navigate(`/projects/${id}/import`);
    };

    /**
     * Two-level grouping: file → sections.
     * - Questions imported with `sourceFile` set are nested under their file row.
     * - Questions without `sourceFile` (manual / legacy) appear under a synthetic
     *   "General" file group so the table shape stays consistent.
     */
    const fileGroups = useMemo(() => {
        const filesByName = new Map();
        for (const q of questions) {
            const fileName = q.sourceFile || 'General';
            if (!filesByName.has(fileName)) {
                filesByName.set(fileName, { fileName, sections: new Map() });
            }
            const file = filesByName.get(fileName);
            const secName = q.section || 'General';
            if (!file.sections.has(secName)) {
                file.sections.set(secName, { name: secName, total: 0, answered: 0 });
            }
            const sec = file.sections.get(secName);
            sec.total += 1;
            if (q.status === 'COMPLETED') sec.answered += 1;
        }
        // Materialise into a render-friendly structure with rolled-up totals.
        return [...filesByName.values()].map((f) => {
            const sectionList = [...f.sections.values()];
            const total = sectionList.reduce((s, x) => s + x.total, 0);
            const answered = sectionList.reduce((s, x) => s + x.answered, 0);
            return {
                fileName: f.fileName,
                sections: sectionList,
                total,
                answered,
                progress: total === 0 ? 0 : Math.round((answered / total) * 100),
            };
        });
    }, [questions]);

    // Auto-expand any newly-arrived file group on first render.
    useEffect(() => {
        if (fileGroups.length === 0) return;
        setExpandedFiles((prev) => {
            const next = new Set(prev);
            fileGroups.forEach((f) => next.add(f.fileName));
            return next;
        });
    }, [fileGroups]);

    // Flat list used by the AI Draft modal selection table — derived for parity
    // with the previous behaviour, ignoring file boundaries.
    const sections = fileGroups.flatMap((f) =>
        f.sections.map((s) => ({
            name: s.name,
            answered: `${s.answered}/${s.total}`,
            progress: s.total === 0 ? 0 : Math.round((s.answered / s.total) * 100),
            status: s.total > 0 && s.answered === s.total ? 'completed' : 'pending',
        }))
    );

    const totalSectionCount = sections.length;

    const toggleFile = (fileName) => {
        setExpandedFiles((prev) => {
            const next = new Set(prev);
            if (next.has(fileName)) next.delete(fileName); else next.add(fileName);
            return next;
        });
    };

    /**
     * On every fileGroups recompute we:
     *   1. Default-select all sections that have appeared for the first time.
     *   2. Drop any keys that no longer correspond to a real section (after a
     *      re-import that removed sections).
     */
    const allKeys = useMemo(
        () => fileGroups.flatMap((f) => f.sections.map((s) => secKey(f.fileName, s.name))),
        [fileGroups]
    );

    useEffect(() => {
        if (allKeys.length === 0) {
            if (selectedKeys.size > 0) setSelectedKeys(new Set());
            return;
        }
        setSelectedKeys((prev) => {
            const knownNow = new Set(allKeys);
            const next = new Set();
            // Carry over previous selections that still exist
            prev.forEach((k) => { if (knownNow.has(k)) next.add(k); });
            // Auto-select any sections that just appeared (first load / re-import)
            for (const k of allKeys) if (!prev.has(k) && !next.has(k)) next.add(k);
            return next;
        });
        // We deliberately depend only on `allKeys` (memoized) — re-running on
        // every selectedKeys change would create an infinite loop.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allKeys]);

    const isSectionSelected = (fileName, sectionName) =>
        selectedKeys.has(secKey(fileName, sectionName));

    const toggleSection = (fileName, sectionName) => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            const k = secKey(fileName, sectionName);
            if (next.has(k)) next.delete(k); else next.add(k);
            return next;
        });
    };

    const fileSelectionState = (file) => {
        const total = file.sections.length;
        if (total === 0) return 'none';
        const selectedCount = file.sections.filter((s) => isSectionSelected(file.fileName, s.name)).length;
        if (selectedCount === 0) return 'none';
        if (selectedCount === total) return 'all';
        return 'some';
    };

    const toggleFileSelection = (file) => {
        const state = fileSelectionState(file);
        const target = state === 'all' ? false : true;
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            file.sections.forEach((s) => {
                const k = secKey(file.fileName, s.name);
                if (target) next.add(k); else next.delete(k);
            });
            return next;
        });
    };

    const headerSelectionState = () => {
        if (allKeys.length === 0) return 'none';
        if (selectedKeys.size === 0) return 'none';
        if (selectedKeys.size === allKeys.length) return 'all';
        return 'some';
    };

    const toggleHeaderSelection = () => {
        const state = headerSelectionState();
        if (state === 'all') {
            setSelectedKeys(new Set());
        } else {
            setSelectedKeys(new Set(allKeys));
        }
    };

    /* ─── Responsive AI dropdown — outside-click + Escape dismiss ───── */
    const aiMenuRef = useRef(null);

    useEffect(() => {
        if (!showAiMenu) return;
        const onMouseDown = (ev) => {
            if (aiMenuRef.current && !aiMenuRef.current.contains(ev.target)) {
                setShowAiMenu(false);
            }
        };
        const onKey = (ev) => { if (ev.key === 'Escape') setShowAiMenu(false); };
        document.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [showAiMenu]);

    /* ─── AI Draft form state (step 2) ──────────────────────────────── */
    const [aiInstructions, setAiInstructions] = useState('');
    const [aiUseQaPairs, setAiUseQaPairs] = useState(true);
    const [aiUseDocuments, setAiUseDocuments] = useState(true);
    // Languages exposed in the dropdown. English is the only currently-supported
    // option; adding more here is enough — the backend passes the value through
    // verbatim and the LLM will be prompted to respond in the chosen language.
    const AI_LANGUAGES = ['English'];
    const [aiLanguage, setAiLanguage] = useState('English');
    const [aiGenerating, setAiGenerating] = useState(false);
    const [aiError, setAiError] = useState(null);

    /* ─── Quality Check modal ───────────────────────────────────────── */
    const [qcModalOpen, setQcModalOpen] = useState(false);
    const [qcLoading, setQcLoading] = useState(false);
    const [qcError, setQcError] = useState(null);
    const [qcResult, setQcResult] = useState(null);

    const handleStartQualityCheck = async () => {
        setShowAiMenu(false);
        setQcModalOpen(true);
        setQcLoading(true);
        setQcError(null);
        setQcResult(null);
        try {
            // Restrict the scan to currently-selected sections; if nothing is
            // selected, the backend treats an empty list as "scan everything".
            const scope = selectedKeys.size > 0 ? [...selectedKeys] : undefined;
            const res = await runProjectQualityCheck(id, scope);
            setQcResult(res);
        } catch (err) {
            console.error('Quality check failed:', err);
            setQcError(err?.response?.data?.message || 'Quality check failed');
        } finally {
            setQcLoading(false);
        }
    };

    const closeQcModal = () => {
        if (qcLoading) return;          // never bail mid-request
        setQcModalOpen(false);
        setQcResult(null);
        setQcError(null);
    };

    if (loading) return <div className="sections-loading">Loading Sections...</div>;

    const hasNoSections = sections.length === 0;

    return (
        <ProjectLayout project={project}>
            <div className="sections-view-container">
                {/* Success Notification */}
                {showSuccess && (
                    <div className="sections-success-toast">
                        <div className="toast-content">
                            <span className="check-circle">✓</span>
                            <span className="msg">Imported Successfully</span>
                        </div>
                        <button className="toast-close" onClick={() => setShowSuccess(false)}>✕</button>
                    </div>
                )}

                <div className="sections-toolbar">
                    <div className="toolbar-left">
                        <h2 className="sections-title">Sections ({sections.length})</h2>
                    </div>
                    <div className="toolbar-right">
                        <button className="btn-secondary-tool">📤 Export</button>
                        <button className="btn-secondary-tool">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 6 }}>
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                            </svg>
                            Authors
                        </button>
                        <button className="btn-secondary-tool">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 6 }}>
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                            </svg>
                            All Sections
                        </button>
                        <div className="ai-dropdown-container" ref={aiMenuRef}>
                            <button
                                className={`btn-responsive-ai ${showAiMenu ? 'open' : ''}`}
                                onClick={() => setShowAiMenu(!showAiMenu)}
                                aria-expanded={showAiMenu}
                                aria-haspopup="menu"
                            >
                                ✦ Responsive AI ▾
                            </button>
                            {showAiMenu && (
                                <div className="ai-menu-popover" role="menu">
                                    <button
                                        type="button"
                                        className="ai-pop-item"
                                        role="menuitem"
                                        onClick={() => { setAiModalStep(1); setShowAiMenu(false); }}
                                    >
                                        <div className="ai-pop-icon sparkle">✦</div>
                                        <div className="text">
                                            <p className="label">AI Draft</p>
                                            <p className="desc">Generate content using Responsive's AI</p>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        className="ai-pop-item"
                                        role="menuitem"
                                        onClick={handleStartQualityCheck}
                                    >
                                        <div className="ai-pop-icon sparkle">✦</div>
                                        <div className="text">
                                            <p className="label">Quality Check</p>
                                            <p className="desc">Check responses for quality issues</p>
                                        </div>
                                    </button>
                                </div>
                            )}
                        </div>
                        <button className="btn-new-section">New Section ▾</button>
                        <button className="btn-plus-action">＋</button>
                    </div>
                </div>

                <div className="sections-content-area">
                    {hasNoSections ? (
                        <div className="sections-empty-state">
                            <div className="empty-content">
                                <p className="welcome">Welcome {user?.email?.split('@')[0] || 'User'},</p>
                                <h3 className="get-started">Get started by adding sections to the project.</h3>
                                <div className="empty-cards">
                                    <div className="empty-card" onClick={handleUploadClick}>
                                        <div className="icon-circle upload">☁</div>
                                        <p>Upload document to import sections and questions</p>
                                        <button className="btn-empty">Upload Document</button>
                                    </div>
                                    <div className="empty-card">
                                        <div className="icon-circle manual">📋</div>
                                        <p>Add new sections manually to organize your questionnaire.</p>
                                        <button className="btn-empty secondary">Add Sections ▾</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="sections-table-wrapper">
                            <table className="sections-data-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: 40 }}>
                                            <input
                                                type="checkbox"
                                                ref={(el) => {
                                                    if (el) el.indeterminate = headerSelectionState() === 'some';
                                                }}
                                                checked={headerSelectionState() === 'all'}
                                                onChange={toggleHeaderSelection}
                                            />
                                        </th>
                                        <th># Section Name</th>
                                        <th>Authors</th>
                                        <th>Reviewers</th>
                                        <th>Guests</th>
                                        <th style={{ width: 140 }}>Answered</th>
                                        <th style={{ width: 140 }}>Questions Reviewed</th>
                                        <th style={{ width: 40 }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {fileGroups.map((file) => {
                                        const isExpanded = expandedFiles.has(file.fileName);
                                        return (
                                            <React.Fragment key={file.fileName}>
                                                {/* File group parent row */}
                                                <tr className="file-group-row" onClick={() => toggleFile(file.fileName)}>
                                                    <td onClick={(e) => e.stopPropagation()}>
                                                        <input
                                                            type="checkbox"
                                                            ref={(el) => {
                                                                if (el) el.indeterminate = fileSelectionState(file) === 'some';
                                                            }}
                                                            checked={fileSelectionState(file) === 'all'}
                                                            onChange={() => toggleFileSelection(file)}
                                                        />
                                                    </td>
                                                    <td className="sec-name-col">
                                                        <div className="name-with-icon file-row-name">
                                                            <span className={`twisty ${isExpanded ? 'open' : ''}`}>▾</span>
                                                            <span className="excel-icon">
                                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="#1d6f42"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M15 9h-6v6h6V9z" fill="#fff" /></svg>
                                                            </span>
                                                            <span className="name file-name">{file.fileName}</span>
                                                        </div>
                                                    </td>
                                                    <td colSpan={3}></td>
                                                    <td>
                                                        <div className="table-progress-cell">
                                                            <span className="count">{file.answered}/{file.total}</span>
                                                            <div className="progress-bar-bg">
                                                                <div className="progress-bar-fill" style={{ width: `${file.progress}%` }}></div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div className="table-progress-cell">
                                                            <span className="count">0/0</span>
                                                            <div className="progress-bar-bg">
                                                                <div className="progress-bar-fill grey"></div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="more-actions">⋮</td>
                                                </tr>

                                                {/* Nested section rows for this file */}
                                                {isExpanded && file.sections.map((sec, sIdx) => {
                                                    const progress = sec.total === 0 ? 0 : Math.round((sec.answered / sec.total) * 100);
                                                    return (
                                                        <tr key={`${file.fileName}::${sec.name}`} className="section-row">
                                                            <td>
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isSectionSelected(file.fileName, sec.name)}
                                                                    onChange={() => toggleSection(file.fileName, sec.name)}
                                                                />
                                                            </td>
                                                            <td className="sec-name-col">
                                                                <div className="name-with-icon section-row-name">
                                                                    <span className="name">{sIdx + 1}. {sec.name}</span>
                                                                </div>
                                                            </td>
                                                            <td><div className="role-add-btn">＋</div></td>
                                                            <td><div className="role-add-btn">＋</div></td>
                                                            <td><div className="role-add-btn">＋</div></td>
                                                            <td>
                                                                <div className="table-progress-cell">
                                                                    <span className="count">{sec.answered}/{sec.total}</span>
                                                                    <div className="progress-bar-bg">
                                                                        <div className="progress-bar-fill" style={{ width: `${progress}%` }}></div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <div className="table-progress-cell">
                                                                    <span className="count">0/0</span>
                                                                    <div className="progress-bar-bg">
                                                                        <div className="progress-bar-fill grey"></div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="more-actions">⋮</td>
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* AI Draft Modal Step 1: Select Sections */}
                {aiModalStep === 1 && (
                    <div className="ai-modal-overlay">
                        <div className="ai-modal-card">
                            <div className="ai-modal-header">
                                <h3>AI Draft : Select Sections</h3>
                                <button className="close-btn" onClick={() => setAiModalStep(0)}>✕</button>
                            </div>
                            <div className="ai-modal-body">
                                <p className="selection-info">Choose the sections that you want AI to answer. <span className="selected-count">Selected ({selectedKeys.size}/{allKeys.length})</span></p>
                                <div className="ai-sec-list">
                                    <table className="ai-sec-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 40 }}>
                                                    <input
                                                        type="checkbox"
                                                        ref={(el) => {
                                                            if (el) el.indeterminate = headerSelectionState() === 'some';
                                                        }}
                                                        checked={headerSelectionState() === 'all'}
                                                        onChange={toggleHeaderSelection}
                                                    />
                                                </th>
                                                <th>Section</th>
                                                <th>Filters</th>
                                                <th>Answered</th>
                                                <th>Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sections.map((sec, idx) => {
                                                // Recover (fileName, sectionName) by walking fileGroups in display order.
                                                const k = allKeys[idx];
                                                const [fileName, sectionName] = k ? k.split('::') : ['', sec.name];
                                                const checked = selectedKeys.has(k);
                                                return (
                                                    <tr key={k || idx} className={checked ? 'selected' : ''}>
                                                        <td>
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() => toggleSection(fileName, sectionName)}
                                                            />
                                                        </td>
                                                        <td>{idx + 1}. {sec.name}</td>
                                                        <td>-</td>
                                                        <td>{sec.answered}</td>
                                                        <td><span className="cal-icon">📅</span></td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            <div className="ai-modal-footer">
                                <button className="btn-cancel" onClick={() => setAiModalStep(0)}>Cancel</button>
                                <button className="btn-next" onClick={() => setAiModalStep(2)}>Next</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* AI Draft Modal Step 2: Instructions & Filters */}
                {aiModalStep === 2 && (
                    <div className="ai-modal-overlay">
                        <div className="ai-modal-card">
                            <div className="ai-modal-header">
                                <div className="header-left-back">
                                    <button className="back-arrow" onClick={() => setAiModalStep(1)}>←</button>
                                    <h3>AI Draft : Instructions & Filters (Optional)</h3>
                                </div>
                                <button className="close-btn" onClick={() => setAiModalStep(0)}>✕</button>
                            </div>
                            <div className="ai-modal-body no-pad">
                                <div className="info-banner">
                                    The filters you choose here will be applied to all the selected sections.
                                </div>
                                <div className="modal-scroll-body">
                                    <div className="form-group-ai">
                                        <label>AI Instructions ⓘ</label>
                                        <textarea
                                            placeholder='Provide instructions such as, "Answer with a focus on our domain, and team excellence in delivering cutting-edge applications tailored to meet diverse client needs."'
                                            rows={4}
                                            value={aiInstructions}
                                            onChange={(e) => setAiInstructions(e.target.value)}
                                        />
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Content Type</label>
                                        <ContentTypeDropdown
                                            useQaPairs={aiUseQaPairs}
                                            useDocuments={aiUseDocuments}
                                            onToggleQaPairs={() => setAiUseQaPairs((v) => !v)}
                                            onToggleDocuments={() => setAiUseDocuments((v) => !v)}
                                        />
                                    </div>

                                    <div className="form-group-ai split">
                                        <div className="field-half">
                                            <label>Tags</label>
                                            <div className="inline-select-wrap">
                                                <select><option>Any</option></select>
                                                <div className="select-placeholder">Select</div>
                                            </div>
                                        </div>
                                        <div className="field-half">
                                            <div className="inline-select-wrap no-label">
                                                <div className="select-placeholder">Exclude Tags</div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Language</label>
                                        <select
                                            className="ai-language-select"
                                            value={aiLanguage}
                                            onChange={(e) => setAiLanguage(e.target.value)}
                                        >
                                            {AI_LANGUAGES.map((lang) => (
                                                <option key={lang} value={lang}>{lang}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {aiError && (
                                        <div className="ai-form-error">⚠ {aiError}</div>
                                    )}
                                </div>
                            </div>
                            <div className="ai-modal-footer">
                                <button className="btn-cancel" onClick={() => setAiModalStep(0)} disabled={aiGenerating}>Cancel</button>
                                <button
                                    className="btn-generate"
                                    onClick={handleGenerate}
                                    disabled={aiGenerating || (!aiUseQaPairs && !aiUseDocuments)}
                                >
                                    {aiGenerating ? 'Generating…' : 'Generate Answers'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Quality Check Modal */}
                {qcModalOpen && (
                    <div className="ai-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) closeQcModal(); }}>
                        <div className="ai-modal-card qc-modal-card">
                            <div className="ai-modal-header">
                                <h3>Quality Check</h3>
                                <button className="close-btn" onClick={closeQcModal} disabled={qcLoading}>✕</button>
                            </div>
                            <div className="ai-modal-body">
                                {qcLoading && (
                                    <div className="qc-status">
                                        <div className="qc-spinner" />
                                        <p>Scanning answers for quality issues…</p>
                                    </div>
                                )}

                                {!qcLoading && qcError && (
                                    <div className="qc-status error">
                                        <p>⚠ {qcError}</p>
                                        <button className="btn-next" onClick={handleStartQualityCheck}>Retry</button>
                                    </div>
                                )}

                                {!qcLoading && !qcError && qcResult && (
                                    <>
                                        <div className="qc-summary">
                                            <span className="qc-pill total">
                                                {qcResult.scanned} scanned
                                            </span>
                                            <span className={`qc-pill ${qcResult.summary.total === 0 ? 'good' : 'warn'}`}>
                                                {qcResult.summary.total === 0
                                                    ? 'No issues found'
                                                    : `${qcResult.summary.total} issue${qcResult.summary.total === 1 ? '' : 's'}`}
                                            </span>
                                            {Object.entries(qcResult.summary.byCode || {}).map(([code, n]) => (
                                                <span key={code} className={`qc-pill code ${code}`}>
                                                    {QC_ISSUE_LABELS[code] || code}: {n}
                                                </span>
                                            ))}
                                        </div>

                                        {qcResult.summary.total === 0 ? (
                                            <div className="qc-empty">
                                                <p>✓ All answers passed the quality checks.</p>
                                            </div>
                                        ) : (
                                            <div className="qc-issue-list">
                                                {qcResult.issues.map((iss) => (
                                                    <div key={iss.questionId} className="qc-issue">
                                                        <div className="qc-issue-head">
                                                            <span className="qc-issue-section">
                                                                {iss.sourceFile ? `${iss.sourceFile} · ` : ''}{iss.section}
                                                            </span>
                                                            <span className="qc-issue-codes">
                                                                {iss.issueCodes.map((c) => (
                                                                    <span key={c} className={`qc-issue-tag ${c}`}>
                                                                        {QC_ISSUE_LABELS[c] || c}
                                                                    </span>
                                                                ))}
                                                            </span>
                                                        </div>
                                                        <div className="qc-issue-q">{iss.question}</div>
                                                        {iss.answerPreview && (
                                                            <div className="qc-issue-a">
                                                                <span className="qc-a-label">Answer:</span>{' '}
                                                                {iss.answerPreview}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                            <div className="ai-modal-footer">
                                <button className="btn-cancel" onClick={closeQcModal} disabled={qcLoading}>Close</button>
                                {!qcLoading && qcResult && (
                                    <button className="btn-next" onClick={handleStartQualityCheck}>Re-run</button>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </ProjectLayout>
    );
};

/**
 * Content Type multi-select dropdown.
 * Looks like the original "Q&A Pairs / Documents ▾" select in the screenshot,
 * shows the picked items as inline pills, opens a panel of checkbox rows on
 * click, and closes on outside-click / Escape.
 */
const ContentTypeDropdown = ({
    useQaPairs,
    useDocuments,
    onToggleQaPairs,
    onToggleDocuments,
}) => {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onMouseDown = (ev) => {
            if (ref.current && !ref.current.contains(ev.target)) setOpen(false);
        };
        const onKey = (ev) => { if (ev.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const pills = [];
    if (useQaPairs) pills.push('Q&A Pairs');
    if (useDocuments) pills.push('Documents');

    return (
        <div className="content-type-dropdown" ref={ref}>
            <button
                type="button"
                className={`content-type-trigger ${open ? 'open' : ''}`}
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-haspopup="listbox"
            >
                <div className="content-type-pills">
                    {pills.length === 0 ? (
                        <span className="placeholder">Select</span>
                    ) : (
                        pills.map((p) => <span key={p} className="pill">{p}</span>)
                    )}
                </div>
                <span className="chevron">▾</span>
            </button>
            {open && (
                <div className="content-type-menu" role="listbox">
                    <label className="content-type-row">
                        <input
                            type="checkbox"
                            checked={useQaPairs}
                            onChange={onToggleQaPairs}
                        />
                        <span>Q&A Pairs</span>
                    </label>
                    <label className="content-type-row">
                        <input
                            type="checkbox"
                            checked={useDocuments}
                            onChange={onToggleDocuments}
                        />
                        <span>Documents</span>
                    </label>
                </div>
            )}
        </div>
    );
};

export default ProjectSections;
