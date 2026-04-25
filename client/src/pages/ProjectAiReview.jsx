import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    getProjectDetail,
    updateQuestionAnswer,
    updateQuestionStatus,
} from '../services/projectApi';
import './ProjectAiReview.css';

/* ──────────────────────────────────────────────────────────────────────────
 * AI Draft – Review Answers
 *
 * Renders the project's REAL questions grouped by `(sourceFile, section)` —
 * one card per active section, with a bottom tab strip listing every
 * available section. The previous version was hardcoded; everything here
 * is now derived from `getProjectDetail(id)`.
 *
 * Section selection (when the user enters this screen via "Generate Answers"
 * from the AI Draft modal) is forwarded via location.state.sectionKeys.
 * If absent, every section in the project is shown.
 *
 * Status semantics for the in-page counters:
 *   - applied        : ProjectQuestion.status === 'COMPLETED' (answer was kept)
 *   - discarded      : isFlagged === true (answer was rejected)
 *   - not_reviewed   : has refinedAnswer/answer but status not yet COMPLETED
 *   - not_found      : has no answer text at all
 * ────────────────────────────────────────────────────────────────────────── */

const ProjectAiReview = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();

    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeKey, setActiveKey] = useState(null);
    const [acting, setActing] = useState({}); // { [questionId]: 'apply' | 'discard' }

    // Sections passed in via "Generate Answers" — used to decide which
    // section tabs to surface. If absent we show everything in the project.
    const sectionScope = location.state?.sectionKeys
        ? new Set(location.state.sectionKeys)
        : null;

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const data = await getProjectDetail(id);
                if (!alive) return;
                setProject(data.project);
                setQuestions(data.questions || []);
            } catch (err) {
                console.error('Failed to load AI review data:', err);
                if (alive) setError(err?.response?.data?.message || 'Failed to load project');
            } finally {
                if (alive) setLoading(false);
            }
        })();
        return () => { alive = false; };
    }, [id]);

    /**
     * Group questions into the (file → section) tree the bottom tab bar
     * iterates over. Order follows insertion order — `Map` preserves it.
     */
    const sectionList = useMemo(() => {
        const map = new Map();
        for (const q of questions) {
            const fileName = q.sourceFile || 'General';
            const sectionName = q.section || 'General';
            const key = `${fileName}::${sectionName}`;
            if (sectionScope && !sectionScope.has(key)) continue;

            if (!map.has(key)) {
                map.set(key, {
                    key,
                    fileName,
                    sectionName,
                    questions: [],
                });
            }
            map.get(key).questions.push(q);
        }
        return [...map.values()];
    }, [questions, sectionScope]);

    // Default active tab = first section. Refresh whenever sectionList changes.
    useEffect(() => {
        if (sectionList.length === 0) {
            setActiveKey(null);
            return;
        }
        if (!activeKey || !sectionList.some((s) => s.key === activeKey)) {
            setActiveKey(sectionList[0].key);
        }
    }, [sectionList, activeKey]);

    const activeSection = sectionList.find((s) => s.key === activeKey) || null;

    /* ─── Per-section + project counters ─────────────────────────────── */
    const counts = useMemo(() => {
        const initial = { applied: 0, discarded: 0, notReviewed: 0, notFound: 0 };
        if (!activeSection) return initial;
        for (const q of activeSection.questions) {
            const ans = (q.refinedAnswer || q.answer || '').trim();
            if (q.isFlagged) { initial.discarded++; continue; }
            if (q.status === 'COMPLETED' && ans) { initial.applied++; continue; }
            if (!ans) { initial.notFound++; continue; }
            initial.notReviewed++;
        }
        return initial;
    }, [activeSection]);

    const projectCounts = useMemo(() => {
        let total = 0, found = 0, reviewed = 0;
        for (const s of sectionList) {
            for (const q of s.questions) {
                total++;
                const ans = (q.refinedAnswer || q.answer || '').trim();
                if (ans) found++;
                if (q.status === 'COMPLETED' || q.isFlagged) reviewed++;
            }
        }
        const percent = total === 0 ? 0 : Math.round((found / total) * 100);
        return { total, found, reviewed, percent };
    }, [sectionList]);

    /* ─── Apply / Discard handlers (real backend writes) ─────────────── */

    const handleApply = async (q) => {
        if (acting[q._id]) return;
        setActing((prev) => ({ ...prev, [q._id]: 'apply' }));
        try {
            const next = await updateQuestionAnswer(q._id, q.refinedAnswer || q.answer);
            setQuestions((prev) =>
                prev.map((row) => (row._id === q._id ? { ...row, ...next } : row))
            );
        } catch (err) {
            console.error('Apply failed:', err);
            alert(err?.response?.data?.message || 'Apply failed.');
        } finally {
            setActing((prev) => { const c = { ...prev }; delete c[q._id]; return c; });
        }
    };

    const handleDiscard = async (q) => {
        if (acting[q._id]) return;
        setActing((prev) => ({ ...prev, [q._id]: 'discard' }));
        try {
            // We model "discard" as flipping `status` back to UNASSIGNED on
            // the server. The card shows the discarded counter via the local
            // isFlagged side-effect we set below to keep the UX honest while
            // the backend persists the status change.
            const next = await updateQuestionStatus(q._id, 'UNASSIGNED');
            setQuestions((prev) =>
                prev.map((row) =>
                    row._id === q._id
                        ? { ...row, ...next, isFlagged: true, refinedAnswer: '' }
                        : row
                )
            );
        } catch (err) {
            console.error('Discard failed:', err);
            alert(err?.response?.data?.message || 'Discard failed.');
        } finally {
            setActing((prev) => { const c = { ...prev }; delete c[q._id]; return c; });
        }
    };

    /* ─── Render ─────────────────────────────────────────────────────── */

    if (loading) {
        return <div className="ai-review-state">Loading AI Review…</div>;
    }
    if (error) {
        return (
            <div className="ai-review-state error">
                <p>⚠ {error}</p>
                <button onClick={() => navigate(`/projects/${id}/sections`)}>Back to Sections</button>
            </div>
        );
    }

    return (
        <div className="ai-review-page">
            <header className="ai-review-header">
                <div className="ai-review-title">
                    <button className="back-icon" onClick={() => navigate(`/projects/${id}/sections`)}>←</button>
                    <div className="brand-square">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
                        </svg>
                    </div>
                    <div>
                        <div className="bc-path">PROJECTS / SECTIONS / {project?.name || ''}</div>
                        <h1>AI Draft: Review Answers</h1>
                    </div>
                </div>

                <div className="ai-review-stats">
                    <div className="stat-item">
                        <span className="stat-label">Answers Found</span>
                        <span className="stat-value green">ⓘ {projectCounts.percent}%</span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-label">Reviewed</span>
                        <span className="stat-value">{projectCounts.reviewed} of {projectCounts.total}</span>
                    </div>
                    <button className="hdr-icon-btn" title="Collapse">-</button>
                    <button className="hdr-icon-btn" title="Close" onClick={() => navigate(`/projects/${id}/sections`)}>✕</button>
                </div>
            </header>

            <main className="ai-review-content">
                {sectionList.length === 0 ? (
                    <div className="ai-review-state empty">
                        <p>No sections to review. Import questions or pick at least one section before generating answers.</p>
                        <button onClick={() => navigate(`/projects/${id}/sections`)}>Back to Sections</button>
                    </div>
                ) : !activeSection ? (
                    <div className="ai-review-state">Select a section.</div>
                ) : (
                    <div className="review-section-card">
                        <div className="section-card-header">
                            <div className="section-card-title">
                                <span className="hamburger">☰</span>
                                {activeSection.sectionName}
                            </div>
                            <div className="section-card-meta">
                                <span className="meta-pill"><span className="dot applied" /> Applied {counts.applied}</span>
                                <span className="meta-pill"><span className="dot discarded" /> Discarded {counts.discarded}</span>
                                <span className="meta-pill"><span className="dot not-reviewed" /> Not Reviewed {counts.notReviewed}</span>
                                <span className="meta-pill"><span className="dot not-found" /> Not Found {counts.notFound}</span>
                                <button className="expand-all-btn">⛶ Expand All</button>
                            </div>
                        </div>

                        <table className="review-table">
                            <thead>
                                <tr>
                                    <th style={{ width: 40 }}><input type="checkbox" readOnly /></th>
                                    <th className="col-q">QUESTIONS</th>
                                    <th className="col-status">STATUS</th>
                                    <th className="col-icons"></th>
                                    <th className="col-a">ANSWERS</th>
                                </tr>
                            </thead>
                            <tbody>
                                {activeSection.questions.length === 0 ? (
                                    <tr>
                                        <td colSpan="5" className="empty-row">No questions in this section.</td>
                                    </tr>
                                ) : (
                                    activeSection.questions.map((q, idx) => {
                                        const ans = (q.refinedAnswer || q.answer || '').trim();
                                        const isApplied = q.status === 'COMPLETED' && ans && !q.isFlagged;
                                        const isDiscarded = q.isFlagged;
                                        const isPending = !!acting[q._id];
                                        return (
                                            <tr key={q._id || idx}>
                                                <td><input type="checkbox" readOnly /></td>
                                                <td className="col-q">
                                                    <span className="q-num">{idx + 1}.</span> {q.question}
                                                </td>
                                                <td className="col-status">
                                                    {isApplied && <span className="status-pill applied">●</span>}
                                                    {isDiscarded && <span className="status-pill discarded">●</span>}
                                                    {!isApplied && !isDiscarded && ans && <span className="status-pill not-reviewed">🕒</span>}
                                                </td>
                                                <td className="col-icons">
                                                    <div className="row-icons">
                                                        <span title="Flag">🏳</span>
                                                        <span title="Notes">🗒</span>
                                                    </div>
                                                </td>
                                                <td className="col-a">
                                                    {ans ? (
                                                        <>
                                                            <div className="answer-text">{ans}</div>
                                                            {!isApplied && !isDiscarded && (
                                                                <div className="answer-actions">
                                                                    <button
                                                                        className="btn-answer-action apply"
                                                                        onClick={() => handleApply(q)}
                                                                        disabled={isPending}
                                                                    >
                                                                        {acting[q._id] === 'apply' ? 'Applying…' : 'Apply'}
                                                                    </button>
                                                                    <button
                                                                        className="btn-answer-action discard"
                                                                        onClick={() => handleDiscard(q)}
                                                                        disabled={isPending}
                                                                    >
                                                                        {acting[q._id] === 'discard' ? 'Discarding…' : 'Discard'}
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <span className="answer-empty">No answer found</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </main>

            {sectionList.length > 0 && (
                <SectionTabBar
                    sections={sectionList}
                    activeKey={activeKey}
                    onPick={setActiveKey}
                />
            )}

            <div className="ai-review-disclaimer">
                Responsive AI can make mistakes. Verify critical information for accuracy.
            </div>
        </div>
    );
};

/**
 * Bottom horizontal scroller of section tabs. Active tab is green; inactive
 * tabs show their progress dot. Left / right arrow buttons scroll the strip
 * when there are too many tabs to fit on screen.
 */
const SectionTabBar = ({ sections, activeKey, onPick }) => {
    const scroller = useRef(null);

    const scroll = (delta) => {
        if (!scroller.current) return;
        scroller.current.scrollBy({ left: delta, behavior: 'smooth' });
    };

    return (
        <nav className="ai-review-bottom-nav">
            <button className="nav-arrow" onClick={() => scroll(-220)}>‹</button>
            <div className="nav-scroll" ref={scroller}>
                {sections.map((sec, idx) => {
                    const total = sec.questions.length;
                    const completed = sec.questions.filter(
                        (q) => q.status === 'COMPLETED' || q.isFlagged
                    ).length;
                    const indicator = total === 0
                        ? '○'
                        : completed === total ? '●' : '◔';
                    return (
                        <button
                            key={sec.key}
                            type="button"
                            className={`nav-section-item ${activeKey === sec.key ? 'active' : ''}`}
                            onClick={() => onPick(sec.key)}
                            title={sec.fileName}
                        >
                            <span className="circle">{indicator}</span>
                            {idx + 1}. {sec.sectionName}
                        </button>
                    );
                })}
            </div>
            <button className="nav-arrow" onClick={() => scroll(220)}>›</button>
        </nav>
    );
};

export default ProjectAiReview;
