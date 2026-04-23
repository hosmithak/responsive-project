import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getWorkProjects, deleteProject } from '../services/workApi';
import { createProject } from '../services/projectApi';
import './MyWork.css';

const MyWork = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [filteredProjects, setFilteredProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [sortConfig, setSortConfig] = useState({ key: 'createdAt', direction: 'desc' });
    const [showModal, setShowModal] = useState(false);
    const [newProject, setNewProject] = useState({ name: '', description: '' });

    useEffect(() => {
        fetchProjects();
    }, []);

    useEffect(() => {
        handleFilterAndSort();
    }, [projects, searchTerm, statusFilter, sortConfig]);

    const fetchProjects = async () => {
        try {
            setLoading(true);
            const data = await getWorkProjects();
            setProjects(data);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleFilterAndSort = () => {
        let result = [...projects];

        // Search
        if (searchTerm) {
            result = result.filter(p =>
                p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (p.description && p.description.toLowerCase().includes(searchTerm.toLowerCase()))
            );
        }

        // Filter
        if (statusFilter !== 'ALL') {
            result = result.filter(p => p.status === statusFilter);
        }

        // Sort
        result.sort((a, b) => {
            let aVal = a[sortConfig.key];
            let bVal = b[sortConfig.key];

            if (sortConfig.key === 'createdAt') {
                aVal = new Date(aVal);
                bVal = new Date(bVal);
            }

            if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

        setFilteredProjects(result);
    };

    const handleSort = (key) => {
        setSortConfig(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const handleDelete = async (e, id) => {
        e.stopPropagation();
        if (window.confirm('Are you sure you want to delete this project and all its questions?')) {
            try {
                await deleteProject(id);
                fetchProjects();
            } catch (err) {
                alert('Failed to delete project');
            }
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
            alert('Failed to create project');
        }
    };

    const handleLogout = () => { logout(); navigate('/login'); };

    const NAV_ITEMS = [
        { href: '/dashboard', label: '🏠 Dashboard' },
        { href: '/my-work', label: '📁 My Work', active: true },
        { href: '/content', label: '📚 Content Library' },
        { href: '/search', label: '🔍 Semantic Search' },
        { href: '/rfp', label: '📄 RFP Automation' },
    ];

    return (
        <main className="mywork-main">
            <header className="mywork-header">
                <div>
                    <div className="breadcrumb">
                        <button className="btn-ghost" onClick={() => navigate('/dashboard')}>🏠 Dashboard</button>
                        <span className="separator">/</span>
                        <span className="current">My Work</span>
                    </div>
                    <h1>My Work</h1>
                    <p>Central workspace to manage all your RFP projects and tasks</p>
                </div>
                <div className="header-actions">
                    <button className="logout-btn-minimal" onClick={handleLogout}>Sign Out</button>
                    <button className="btn-primary" onClick={() => setShowModal(true)}>
                        + New Project
                    </button>
                </div>
            </header>

            <div className="controls-bar">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input
                        type="text"
                        placeholder="Search projects..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="filters">
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                        <option value="ALL">All Statuses</option>
                        <option value="ACTIVE">Active</option>
                        <option value="COMPLETED">Completed</option>
                    </select>
                </div>
            </div>

            {loading ? (
                <div className="loading-state">Loading your workspace...</div>
            ) : (
                <div className="table-container">
                    <table className="work-table">
                        <thead>
                            <tr>
                                <th onClick={() => handleSort('name')}>Project Name {sortConfig.key === 'name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</th>
                                <th onClick={() => handleSort('status')}>Status</th>
                                <th>Progress</th>
                                <th>Stats</th>
                                <th onClick={() => handleSort('createdAt')}>Created Date</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredProjects.length > 0 ? (
                                filteredProjects.map(p => (
                                    <tr key={p._id} onClick={() => navigate(`/my-work/${p._id}`)} className="clickable-row">
                                        <td>
                                            <div className="project-name-cell">
                                                <strong>{p.name}</strong>
                                                <span className="project-desc-hint">{p.description}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={`status-badge status-${p.status.toLowerCase()}`}>
                                                {p.status}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="progress-cell">
                                                <div className="progress-bar-mini">
                                                    <div className="progress-fill" style={{ width: `${p.completionPercentage}%` }}></div>
                                                </div>
                                                <span className="pct-text">{p.completionPercentage}%</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="stats-text">{p.completedQuestions}/{p.totalQuestions} Qs</span>
                                        </td>
                                        <td>{new Date(p.createdAt).toLocaleDateString()}</td>
                                        <td>
                                            <button className="btn-delete-icon" onClick={(e) => handleDelete(e, p._id)}>🗑️</button>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="6" className="empty-table">No projects found matching your criteria.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {showModal && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h2>Create New Project</h2>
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
    );
};

export default MyWork;
