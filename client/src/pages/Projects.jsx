import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getProjects, createProject } from '../services/projectApi';
import './Projects.css';

const Projects = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [newProject, setNewProject] = useState({ name: '', description: '' });
    const [error, setError] = useState('');

    useEffect(() => {
        fetchProjects();
    }, []);

    const fetchProjects = async () => {
        try {
            const data = await getProjects();
            setProjects(data);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        try {
            await createProject(newProject);
            setShowModal(false);
            setNewProject({ name: '', description: '' });
            fetchProjects();
        } catch (err) {
            setError('Failed to create project');
        }
    };

    const handleLogout = () => { logout(); navigate('/login'); };

    const NAV_ITEMS = [
        { href: '/dashboard', label: '🏠 Dashboard' },
        { href: '/projects', label: '📁 Projects', active: true },
        { href: '/content', label: '📚 Content Library' },
        { href: '/search', label: '🔍 Semantic Search' },
        { href: '/rfp', label: '📄 RFP Automation' },
        { href: '/analytics', label: '📊 Analytics' },
    ];

    return (
        <div className="projects-wrapper">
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

            <main className="projects-main">
                <header className="projects-header">
                    <div>
                        <h1>RFP Projects</h1>
                        <p>Manage your active proposals and team assignments</p>
                    </div>
                    <button className="btn-primary" onClick={() => setShowModal(true)}>
                        + New Project
                    </button>
                </header>

                {loading ? (
                    <div className="loading-state">Loading projects...</div>
                ) : (
                    <div className="projects-grid">
                        {projects.map(p => (
                            <div key={p._id} className="project-card" onClick={() => navigate(`/projects/${p._id}`)}>
                                <h3>{p.name}</h3>
                                <p>{p.description || 'No description provided.'}</p>
                                <div className="project-meta">
                                    <span className={`status-badge status-${p.status.toLowerCase()}`}>
                                        {p.status}
                                    </span>
                                    <span className="date-hint">
                                        {new Date(p.createdAt).toLocaleDateString()}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {showModal && (
                    <div className="modal-overlay">
                        <div className="modal-content">
                            <h2>Create New Project</h2>
                            {error && <p className="error-msg">{error}</p>}
                            <form onSubmit={handleCreate}>
                                <div className="form-group">
                                    <label>Project Name</label>
                                    <input
                                        type="text"
                                        required
                                        value={newProject.name}
                                        onChange={e => setNewProject({ ...newProject, name: e.target.value })}
                                        className="form-control"
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Description</label>
                                    <textarea
                                        rows={3}
                                        value={newProject.description}
                                        onChange={e => setNewProject({ ...newProject, description: e.target.value })}
                                        className="form-control"
                                    />
                                </div>
                                <div className="modal-actions">
                                    <button type="button" className="btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                                    <button type="submit" className="btn-primary">Create Project</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export default Projects;
