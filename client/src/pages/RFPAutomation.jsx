import { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { processRFP, uploadRFP, extractQuestionsFromFile } from '../services/rfpApi';
import { createProject, addProjectQuestions } from '../services/projectApi';
import './RFPAutomation.css';

const MATCH_ICONS = { strong: '✅', medium: '⚡', none: '❌', error: '⚠️' };
const MATCH_LABELS = { strong: 'Strong', medium: 'Medium', none: 'No Match', error: 'Error' };

// ── CSV export helper ──────────────────────────────────────────────────────────
function exportCSV(results) {
    const header = ['Question', 'Answer', 'Confidence (%)', 'Match Type', 'Category', 'Tags'];
    const rows = results.map((r) => [
        `"${(r.question || '').replace(/"/g, '""')}"`,
        `"${(r.answer || '').replace(/"/g, '""')}"`,
        Math.round((r.confidence || 0) * 100),
        r.matchType,
        r.category || '',
        (r.tags || []).join('; '),
    ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rfp-results-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

const RFPAutomation = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [mode, setMode] = useState('text');   // 'text' | 'file'
    const [textInput, setTextInput] = useState('');
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);     // { summary, results, questionsExtracted }
    const [rawVisible, setRawVisible] = useState({}); // { index: boolean }
    const [saving, setSaving] = useState(false);
    const fileRef = useRef(null);

    const handleLogout = () => { logout(); navigate('/login'); };

    const toggleRaw = (index) => {
        setRawVisible(prev => ({ ...prev, [index]: !prev[index] }));
    };

    const handleSaveToProject = async () => {
        if (!result || !result.results.length) return;
        setSaving(true);
        try {
            const projectName = `RFP - ${file ? file.name : 'New Project'} - ${new Date().toLocaleDateString()}`;
            const project = await createProject({
                name: projectName,
                description: `Automatically created from ${mode === 'file' ? 'document upload' : 'text input'}.`
            });

            await addProjectQuestions(project._id, result.results);
            navigate(`/projects/${project._id}`);
        } catch (err) {
            alert('Failed to save to project');
        } finally {
            setSaving(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setResult(null);
        setLoading(true);

        try {
            let data;
            if (mode === 'file') {
                if (!file) { setError('Please select a file'); setLoading(false); return; }

                const ext = file.name.split('.').pop().toLowerCase();
                if (['pdf', 'docx'].includes(ext)) {
                    // Use new extraction endpoint for complex docs
                    data = await extractQuestionsFromFile(file);
                } else {
                    // Use legacy flow for simple TXT/CSV
                    data = await uploadRFP(file);
                }
            } else {
                const questions = textInput
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                if (questions.length === 0) { setError('Enter at least one question'); setLoading(false); return; }
                data = await processRFP(questions);
            }
            setResult(data);
        } catch (err) {
            setError(err.response?.data?.message || 'Processing failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleReset = () => {
        setResult(null);
        setError('');
        setTextInput('');
        setFile(null);
        if (fileRef.current) fileRef.current.value = '';
    };

    const NAV_ITEMS = [
        { href: '/dashboard', label: '🏠 Dashboard' },
        { href: '/projects', label: '📁 Projects' },
        { href: '/content', label: '📚 Content Library' },
        { href: '/search', label: '🔍 Semantic Search' },
        { href: '/rfp', label: '📄 RFP Automation', active: true },
        { href: '/analytics', label: '📊 Analytics' },
    ];

    return (
        <div className="rfp-wrapper">
            {/* Sidebar */}
            <aside className="sidebar">
                <div className="sidebar-logo">⚡ Responsive</div>
                <nav className="sidebar-nav">
                    {NAV_ITEMS.map((n) => (
                        <a key={n.href} href={n.href} className={`nav-item ${n.active ? ' active' : ''}`}>
                            {n.label}
                        </a>
                    ))}
                </nav>
                <div className="sidebar-footer">
                    <div className="user-info">
                        <div className="avatar">{user?.email?.[0]?.toUpperCase()}</div>
                        <div>
                            <p className="user-email">{user?.email}</p>
                            <span className="role-badge">{user?.role}</span>
                        </div>
                    </div>
                    <button className="logout-btn" onClick={handleLogout}>Sign Out</button>
                </div>
            </aside>

            {/* Main */}
            <main className="rfp-main">
                <header className="rfp-header">
                    <div>
                        <h1>RFP Automation</h1>
                        <p>Extract questions from docs or paste text — we'll generate answers automatically</p>
                    </div>
                    <div className="header-badge">AI-Powered</div>
                </header>

                {!result ? (
                    /* ── Input Card ─────────────────────────────────────────── */
                    <section className="rfp-card">
                        {/* Mode toggle */}
                        <div className="mode-toggle">
                            <button
                                className={`toggle-btn ${mode === 'text' ? ' active' : ''}`}
                                onClick={() => setMode('text')}
                                type="button"
                            >📝 Paste Questions</button>
                            <button
                                className={`toggle-btn ${mode === 'file' ? ' active' : ''}`}
                                onClick={() => setMode('file')}
                                type="button"
                            >📎 Upload Document</button>
                        </div>

                        {error && <div className="msg error">{error}</div>}

                        <form onSubmit={handleSubmit} className="rfp-form">
                            {mode === 'text' ? (
                                <div className="form-group">
                                    <label>Questions <span className="hint">(one per line, max 100)</span></label>
                                    <textarea
                                        rows={10}
                                        placeholder={
                                            'What is your data retention policy?\nDo you comply with GDPR?\nWhat security certifications do you hold?\nDescribe your disaster recovery process.'
                                        }
                                        value={textInput}
                                        onChange={(e) => setTextInput(e.target.value)}
                                        disabled={loading}
                                    />
                                    <div className="char-count">
                                        {textInput.split('\n').filter((l) => l.trim()).length} question(s) detected
                                    </div>
                                </div>
                            ) : (
                                <div className="upload-zone">
                                    <div className="upload-icon">📎</div>
                                    <p className="upload-title">Upload an RFP Document</p>
                                    <p className="upload-hint">Supports .pdf, .docx, .txt, .csv</p>
                                    <input
                                        ref={fileRef}
                                        type="file"
                                        accept=".pdf,.docx,.txt,.csv"
                                        onChange={(e) => setFile(e.target.files[0] || null)}
                                        className="file-input"
                                        id="rfp-file"
                                    />
                                    <label htmlFor="rfp-file" className="file-label">
                                        {file ? `📄 ${file.name}` : 'Choose File'}
                                    </label>
                                    {file && (
                                        <span className="file-size">
                                            {(file.size / 1024).toFixed(1)} KB
                                        </span>
                                    )}
                                </div>
                            )}

                            <button
                                className="btn-primary"
                                type="submit"
                                disabled={loading}
                            >
                                {loading
                                    ? <><span className="btn-spin" /> Processing…</>
                                    : '🚀 Generate Answers'
                                }
                            </button>
                        </form>
                    </section>
                ) : (
                    /* ── Results Section ──────────────────────────────────── */
                    <>
                        {/* Summary bar */}
                        <div className="summary-bar">
                            <div className="sum-chip total">
                                {result.questionsExtracted !== undefined
                                    ? `🔍 ${result.questionsExtracted} Questions Extracted`
                                    : `📋 ${result.summary.total} Questions`
                                }
                            </div>

                            <div className="sum-chip strong">
                                ✅ {result.summary.strong} Strong
                            </div>
                            <div className="sum-chip medium">
                                ⚡ {result.summary.medium} Medium
                            </div>
                            <div className="sum-chip none">
                                ❌ {result.summary.none} No Match
                            </div>
                            <div className="summary-actions">
                                <button
                                    className="btn-primary"
                                    onClick={handleSaveToProject}
                                    disabled={saving}
                                >
                                    {saving ? 'Saving...' : '🚀 Export to Project'}
                                </button>
                                <button className="btn-outline" onClick={() => exportCSV(result.results)}>
                                    ⬇ Download CSV
                                </button>
                                <button className="btn-ghost" onClick={handleReset}>
                                    ← New Request
                                </button>
                            </div>
                        </div>

                        {/* Results table */}
                        <section className="rfp-card table-card">
                            <div className="table-scroll">
                                <table className="results-table">
                                    <thead>
                                        <tr>
                                            <th>#</th>
                                            <th>Question</th>
                                            <th>Answer</th>
                                            <th>Confidence</th>
                                            <th>Match</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {result.results.map((row, i) => (
                                            <tr key={i} className={`row-${row.matchType}`}>
                                                <td className="td-num">{i + 1}</td>
                                                <td className="td-question">{row.question}</td>
                                                <td className="td-answer">
                                                    {row.answer ? (
                                                        <div className="ans-cell-wrap">
                                                            <div className="ans-text">
                                                                {rawVisible[i] ? row.rawAnswer : row.answer}
                                                            </div>
                                                            <div className="ans-actions">
                                                                {row.rawAnswer && (
                                                                    <button
                                                                        className="toggle-inline-btn"
                                                                        onClick={() => toggleRaw(i)}
                                                                    >
                                                                        {rawVisible[i] ? '✨ Show Refined' : '📁 Show Original'}
                                                                    </button>
                                                                )}
                                                                {row.isRefined && !rawVisible[i] && (
                                                                    <span className="mini-ai-badge">✨ AI Refined</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="no-ans">—</span>
                                                    )}
                                                    {row.category && (
                                                        <span className="inline-badge">{row.category}</span>
                                                    )}
                                                </td>
                                                <td className="td-conf">
                                                    <div className="mini-bar-wrap">
                                                        <span className="conf-pct">
                                                            {Math.round((row.confidence || 0) * 100)}%
                                                        </span>
                                                        <div className="mini-bar">
                                                            <div
                                                                className={`mini-fill fill-${row.matchType}`}
                                                                style={{ width: `${Math.round((row.confidence || 0) * 100)}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="td-match">
                                                    <span className={`match-badge badge-${row.matchType}`}>
                                                        {MATCH_ICONS[row.matchType]}{' '}
                                                        {MATCH_LABELS[row.matchType]}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </>
                )}

                {/* Loading overlay */}
                {loading && (
                    <div className="processing-overlay">
                        <div className="processing-box">
                            <span className="big-spinner" />
                            <h3>Processing RFP…</h3>
                            <p>Generating embeddings &amp; matching answers</p>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export default RFPAutomation;
