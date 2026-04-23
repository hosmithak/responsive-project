import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { addContent, getContent, deleteContent } from '../services/contentApi';
import { useNavigate } from 'react-router-dom';
import './ContentLibrary.css';

const ContentLibrary = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [contents, setContents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [filterCategory, setFilterCategory] = useState('');

    const [form, setForm] = useState({
        question: '',
        answer: '',
        category: 'General',
        tags: '',
    });

    const fetchContents = useCallback(async () => {
        setLoading(true);
        try {
            const data = await getContent({ category: filterCategory });
            setContents(data.contents || []);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to load content');
        } finally {
            setLoading(false);
        }
    }, [filterCategory]);

    useEffect(() => {
        fetchContents();
    }, [fetchContents]);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        setError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!form.question.trim() || !form.answer.trim()) {
            return setError('Question and answer are required');
        }
        setSubmitting(true);
        try {
            await addContent({
                question: form.question,
                answer: form.answer,
                category: form.category || 'General',
                tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
            });
            setForm({ question: '', answer: '', category: 'General', tags: '' });
            setSuccessMsg('Content added successfully!');
            setTimeout(() => setSuccessMsg(''), 3000);
            fetchContents();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to add content');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this content entry?')) return;
        try {
            await deleteContent(id);
            setContents((prev) => prev.filter((c) => c._id !== id));
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to delete content');
        }
    };

    const handleLogout = () => { logout(); navigate('/login'); };

    return (
        <div className="cl-wrapper">
            {/* Sidebar */}
            <aside className="sidebar">
                <div className="sidebar-logo">⚡ Responsive</div>
                <nav className="sidebar-nav">
                    <a href="/dashboard" className="nav-item">🏠 Dashboard</a>
                    <a href="/projects" className="nav-item">📁 Projects</a>
                    <a href="/content" className="nav-item active">📚 Content Library</a>
                    <a href="/search" className="nav-item">🔍 Semantic Search</a>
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
            <main className="cl-main">
                <header className="cl-header">
                    <div>
                        <h1>Content Library</h1>
                        <p>Manage reusable Q&amp;A pairs for your response projects</p>
                    </div>
                    <div className="header-badge">{contents.length} entries</div>
                </header>

                {/* Add Content Form */}
                <section className="cl-card form-card">
                    <h2>➕ Add New Content</h2>
                    {error && <div className="msg error">{error}</div>}
                    {successMsg && <div className="msg success">{successMsg}</div>}
                    <form onSubmit={handleSubmit} className="cl-form">
                        <div className="form-row">
                            <div className="form-group">
                                <label>Question *</label>
                                <input
                                    name="question"
                                    type="text"
                                    placeholder="e.g. What is your data retention policy?"
                                    value={form.question}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                        </div>
                        <div className="form-row">
                            <div className="form-group">
                                <label>Answer *</label>
                                <textarea
                                    name="answer"
                                    rows={4}
                                    placeholder="Provide a detailed, reusable answer..."
                                    value={form.answer}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                        </div>
                        <div className="form-row two-cols">
                            <div className="form-group">
                                <label>Category</label>
                                <input
                                    name="category"
                                    type="text"
                                    placeholder="e.g. Security, Legal, Pricing"
                                    value={form.category}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="form-group">
                                <label>Tags <span className="hint">(comma-separated)</span></label>
                                <input
                                    name="tags"
                                    type="text"
                                    placeholder="e.g. gdpr, compliance, data"
                                    value={form.tags}
                                    onChange={handleChange}
                                />
                            </div>
                        </div>
                        <button className="btn-primary" type="submit" disabled={submitting}>
                            {submitting ? <span className="btn-spin" /> : '+ Add to Library'}
                        </button>
                    </form>
                </section>

                {/* Filter bar */}
                <div className="filter-bar">
                    <input
                        type="text"
                        placeholder="🔍 Filter by category..."
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                    />
                </div>

                {/* Content List */}
                <section className="cl-list">
                    {loading ? (
                        <div className="loading-box"><span className="spinner" /></div>
                    ) : contents.length === 0 ? (
                        <div className="empty-state">
                            <p className="empty-icon">📚</p>
                            <h3>No content yet</h3>
                            <p>Use the form above to add your first Q&amp;A pair.</p>
                        </div>
                    ) : (
                        contents.map((item) => (
                            <div className="content-card" key={item._id}>
                                <div className="card-header">
                                    <span className="category-badge">{item.category}</span>
                                    <span className="card-date">
                                        {new Date(item.createdAt).toLocaleDateString('en-US', {
                                            year: 'numeric', month: 'short', day: 'numeric',
                                        })}
                                    </span>
                                </div>
                                <h3 className="card-question">{item.question}</h3>
                                <p className="card-answer">{item.answer}</p>
                                {item.tags?.length > 0 && (
                                    <div className="tag-list">
                                        {item.tags.map((tag) => (
                                            <span className="tag" key={tag}>{tag}</span>
                                        ))}
                                    </div>
                                )}
                                <div className="card-footer">
                                    <span className="creator">
                                        by {item.createdBy?.email || 'Unknown'}
                                    </span>
                                    {user?.role === 'ADMIN' && (
                                        <button
                                            className="delete-btn"
                                            onClick={() => handleDelete(item._id)}
                                        >
                                            🗑 Delete
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </section>
            </main>
        </div>
    );
};

export default ContentLibrary;
