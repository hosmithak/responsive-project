import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { matchQuestion } from '../services/matchApi';
import './SemanticSearch.css';

const MATCH_ICONS = { strong: '✅', medium: '⚡', none: '❌' };
const MATCH_LABELS = { strong: 'Strong Match', medium: 'Medium Match', none: 'No Match' };

const SemanticSearch = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [question, setQuestion] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);
    const [showRaw, setShowRaw] = useState(false);

    const handleLogout = () => { logout(); navigate('/login'); };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!question.trim()) return setError('Please enter a question');
        setError('');
        setResult(null);
        setLoading(true);
        try {
            const data = await matchQuestion(question.trim());
            setResult(data);
        } catch (err) {
            setError(err.response?.data?.message || 'Matching failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const confidencePct = result ? Math.round((result.confidence || 0) * 100) : 0;

    return (
        <div className="ss-wrapper">
            {/* Sidebar */}
            <aside className="sidebar">
                <div className="sidebar-logo">⚡ Responsive</div>
                <nav className="sidebar-nav">
                    <a href="/dashboard" className="nav-item">🏠 Dashboard</a>
                    <a href="/projects" className="nav-item">📁 Projects</a>
                    <a href="/content" className="nav-item">📚 Content Library</a>
                    <a href="/search" className="nav-item active">🔍 Semantic Search</a>
                    <a href="/rfp" className="nav-item">📄 RFP Automation</a>
                    <a href="/analytics" className="nav-item">📊 Analytics</a>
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
            <main className="ss-main">
                <header className="ss-header">
                    <div>
                        <h1>Semantic Search</h1>
                        <p>Ask any question — we'll find the best answer from your Content Library</p>
                    </div>
                    <div className="header-badge">AI-Powered</div>
                </header>

                {/* Query Card */}
                <section className="ss-card query-card">
                    <h2>🔍 Ask a Question</h2>
                    {error && <div className="msg error">{error}</div>}
                    <form onSubmit={handleSubmit} className="ss-form">
                        <div className="form-group">
                            <label>Your Question</label>
                            <input
                                type="text"
                                placeholder="e.g. What is your data retention policy?"
                                value={question}
                                onChange={(e) => { setQuestion(e.target.value); setError(''); }}
                                disabled={loading}
                                autoFocus
                            />
                        </div>
                        <button className="btn-primary" type="submit" disabled={loading || !question.trim()}>
                            {loading ? <span className="btn-spin" /> : '🔍 Find Best Match'}
                        </button>
                    </form>
                </section>

                {/* Loading */}
                {loading && (
                    <div className="loading-box">
                        <span className="spinner" />
                        <p>Searching Content Library…</p>
                    </div>
                )}

                {/* Result */}
                {!loading && result && (
                    <>
                        {/* Best match */}
                        <section className={`ss-card result-card match-${result.matchType}`}>
                            <div className="result-header">
                                <div className="match-meta-info">
                                    <span className={`match-badge badge-${result.matchType}`}>
                                        {MATCH_ICONS[result.matchType]} {MATCH_LABELS[result.matchType]}
                                    </span>
                                    {result.rawAnswer && (
                                        <span className="ai-refine-badge">✨ AI Refined</span>
                                    )}
                                </div>
                                <div className="confidence-wrap">
                                    <span className="confidence-label">Confidence</span>
                                    <span className="confidence-pct">{confidencePct}%</span>
                                    <div className="confidence-bar">
                                        <div
                                            className={`confidence-fill fill-${result.matchType}`}
                                            style={{ width: `${confidencePct}%` }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {result.matchType !== 'none' ? (
                                <>
                                    <div className="result-meta">
                                        {result.category && (
                                            <span className="category-badge">{result.category}</span>
                                        )}
                                        <span className="source-badge">📂 Content Library</span>
                                    </div>
                                    <h3 className="result-question">Q: {result.question}</h3>

                                    <div className="answer-section">
                                        <p className="result-answer">
                                            {showRaw ? result.rawAnswer : result.answer}
                                        </p>
                                        {result.rawAnswer && (
                                            <button
                                                className="toggle-raw-btn"
                                                onClick={() => setShowRaw(!showRaw)}
                                            >
                                                {showRaw ? '✨ Show AI Refined' : '📁 Show Original Content'}
                                            </button>
                                        )}
                                    </div>
                                    {result.tags?.length > 0 && (
                                        <div className="tag-list">
                                            {result.tags.map((t) => (
                                                <span className="tag" key={t}>{t}</span>
                                            ))}
                                        </div>
                                    )}
                                    {result.note && (
                                        <p className="result-note">ℹ️ {result.note}</p>
                                    )}
                                </>
                            ) : (
                                <div className="no-match">
                                    <p className="no-match-icon">🔎</p>
                                    <h3>No relevant answer found</h3>
                                    <p>
                                        {result.message || 'Try rephrasing your question, or add more Q&A entries to the Content Library.'}
                                    </p>
                                    <a href="/content" className="btn-outline">➕ Add Content</a>
                                </div>
                            )}
                        </section>

                        {/* Top 3 Matches */}
                        {result.topMatches?.length > 1 && result.matchType !== 'none' && (
                            <section className="ss-card">
                                <h2>📋 Top {result.topMatches.length} Matches</h2>
                                <div className="top-matches">
                                    {result.topMatches.map((m, i) => (
                                        <div key={i} className={`top-match-item match-border-${m.matchType}`}>
                                            <div className="top-match-header">
                                                <span className="top-match-rank">#{i + 1}</span>
                                                <span className={`match-badge badge-${m.matchType} badge-sm`}>
                                                    {MATCH_ICONS[m.matchType]} {Math.round(m.confidence * 100)}%
                                                </span>
                                                {m.category && (
                                                    <span className="category-badge">{m.category}</span>
                                                )}
                                            </div>
                                            <p className="top-match-q"><strong>Q:</strong> {m.question}</p>
                                            <p className="top-match-a">{m.answer}</p>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </>
                )}

                {/* Empty state (before search) */}
                {!loading && !result && !error && (
                    <div className="empty-state">
                        <p className="empty-icon">🧠</p>
                        <h3>Semantic search ready</h3>
                        <p>Type your question above and we'll find the best match using AI embeddings.</p>
                    </div>
                )}
            </main>
        </div>
    );
};

export default SemanticSearch;
