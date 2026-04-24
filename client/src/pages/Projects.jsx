import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getProjects, createProject, updateProject, createAutomatedProject } from '../services/projectApi';
import NavMenu from '../components/NavMenu';
import ViewSelectionModal from '../components/ViewSelectionModal';
import './Projects.css';

const Projects = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showViewModal, setShowViewModal] = useState(false);
    const [selectedProject, setSelectedProject] = useState(null);
    const [newProject, setNewProject] = useState({ 
        name: '', 
        description: '', 
        clientName: '', 
        dueDate: '', 
        stage: 'Opportunity', 
        type: 'RFP',
        autoSaveToLibrary: true
    });
    const [error, setError] = useState('');
    const [selectedIds, setSelectedIds] = useState([]);
    const [viewMode, setViewMode] = useState('ACTIVE');
    const [searchQuery, setSearchQuery] = useState('');
    const [sideTab, setSideTab] = useState('Active Projects');
    const [isNavOpen, setIsNavOpen] = useState(false);
    const [rfpFile, setRfpFile] = useState(null);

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
        setLoading(true);
        try {
            if (rfpFile) {
                const formData = new FormData();
                formData.append('file', rfpFile);
                formData.append('name', newProject.name);
                formData.append('clientName', newProject.clientName);
                formData.append('dueDate', newProject.dueDate);
                formData.append('autoSaveToLibrary', newProject.autoSaveToLibrary);
                
                const res = await createAutomatedProject(formData);
                alert(`RFP processed successfully! ${res.totalQuestions} questions extracted, ${res.savedToLibrary} added to Library.`);
            } else {
                await createProject(newProject);
            }
            
            setShowCreateModal(false);
            setNewProject({ name: '', description: '', clientName: '', dueDate: '', stage: 'Opportunity', type: 'RFP' });
            setRfpFile(null);
            fetchProjects();
        } catch (err) {
            setError('Failed to create project');
        } finally {
            setLoading(false);
        }
    };

    const handleProjectClick = (project) => {
        setSelectedProject(project);
        setShowViewModal(true);
    };

    const handleViewSelect = (mode) => {
        console.log(`Navigating to project ${selectedProject._id} in ${mode} mode`);
        navigate(`/projects/${selectedProject._id}/${mode}`);
        setShowViewModal(false);
    };

    const filteredProjects = projects.filter(p => {
        const statusMatch = p.status === viewMode;
        const searchMatch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.clientName || '').toLowerCase().includes(searchQuery.toLowerCase());
        return statusMatch && searchMatch;
    });

    const recentProjects = projects.slice(0, 5);

    if (loading) return <div className="loading">Loading projects...</div>;

    return (
        <main className="projects-page-container">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />
            
            <aside className="projects-sidebar">
                <div className="sidebar-header" onClick={() => setIsNavOpen(!isNavOpen)}>
                    <div className="launcher-icon">⠿</div>
                    <div className="sidebar-logo">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                            <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#76bc21" />
                            <path d="M2 17L12 22L22 17" stroke="#76bc21" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </div>
                </div>
                <nav className="sidebar-nav-list">
                    {[
                        { id: 'Active Projects', icon: '📁', count: projects.filter(p => p.status === 'ACTIVE').length },
                        { id: 'Project Templates', icon: '📄', count: 5 },
                        { id: 'Archived', icon: '📦', count: projects.filter(p => p.status === 'ARCHIVED').length },
                        { id: 'Trash', icon: '🗑️', count: 0 }
                    ].map(tab => (
                        <div
                            key={tab.id}
                            className={`side-nav-item ${sideTab === tab.id ? 'active' : ''}`}
                            onClick={() => {
                                setSideTab(tab.id);
                                if (tab.id === 'Archived') setViewMode('ARCHIVED');
                                else setViewMode('ACTIVE');
                            }}
                        >
                            <span className="nav-icon">{tab.icon}</span>
                            <span className="nav-label">{tab.id}</span>
                            <span className="nav-count">{tab.count}</span>
                        </div>
                    ))}
                </nav>
            </aside>

            <div className="projects-main-content">
                <header className="page-header">
                    <div className="header-left">
                        <div className="breadcrumb">Projects / {sideTab}</div>
                        <h1>{sideTab}</h1>
                    </div>
                    <div className="header-right">
                        <div className="header-badges">
                            <span className="badge-live">99+</span>
                            <span className="badge-ask">Ask</span>
                        </div>
                        <div className="header-icons">
                            <span className="h-icon">❓</span>
                            <span className="h-icon">🔔</span>
                            <div className="h-profile">AS</div>
                        </div>
                    </div>
                </header>

                <div className="projects-toolbar">
                    <div className="toolbar-left">
                        <button className="btn-new-project" onClick={() => setShowCreateModal(true)}>
                            <span className="plus">+</span> New Project <span className="chevron">▼</span>
                        </button>
                        <div className="search-wrapper">
                            <span className="search-icon">🔍</span>
                            <input 
                                type="text" 
                                placeholder="Search" 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            <span className="filter-icon">⚙️</span>
                        </div>
                    </div>
                    <div className="toolbar-right">
                        <button className="btn-icon-view active">⊞</button>
                        <button className="btn-icon-view">☰</button>
                        <button className="btn-all-projects">All Projects</button>
                    </div>
                </div>

                <section className="recent-section">
                    <div className="section-label">Recent</div>
                    <div className="recent-grid">
                        {recentProjects.map(p => (
                            <div key={p._id} className="recent-card" onClick={() => handleProjectClick(p)}>
                                <div className="recent-card-top">
                                    <span className="p-icon">📄</span>
                                    <span className="p-title">{p.name}</span>
                                </div>
                                <div className={`recent-card-status ${p.status.toLowerCase()}`}>
                                    {p.status === 'ACTIVE' ? 'Current' : 'Completed'}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="table-section">
                    <div className="table-filter-tabs">
                        <div className="tab active">All Active Projects <span className="count">{filteredProjects.length}</span> <span className="chevron">▼</span></div>
                    </div>
                    <table className="projects-table">
                        <thead>
                            <tr>
                                <th className="th-check"><input type="checkbox" /></th>
                                <th>Project Name ⇅</th>
                                <th>Questions Answered ⇅</th>
                                <th>Project Due Date ⇅</th>
                                <th>Client Name ⇅</th>
                                <th>Project Stage ⇅</th>
                                <th>Project Type ⇅</th>
                                <th>Project Values ⇅</th>
                                <th>Sections</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredProjects.map(p => (
                                <tr key={p._id} onClick={() => handleProjectClick(p)}>
                                    <td className="td-check" onClick={e => e.stopPropagation()}><input type="checkbox" /></td>
                                    <td className="td-name">
                                        <div className="name-cell">
                                            <span className="icon">📄</span> {p.name}
                                        </div>
                                    </td>
                                    <td className="td-progress">
                                        <div className="progress-bar-wrap">
                                            <div className="progress-labels">
                                                <span>{p.answeredCount || 0}/{p.questionCount || 0}</span>
                                                <span>{p.questionCount > 0 ? Math.round((p.answeredCount / p.questionCount) * 100) : 0}%</span>
                                            </div>
                                            <div className="bar-bg">
                                                <div className="bar-fill" style={{ width: `${p.questionCount > 0 ? (p.answeredCount / p.questionCount) * 100 : 0}%` }}></div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>2025-03-25</td>
                                    <td>{p.clientName || 'N/A'}</td>
                                    <td>
                                        <span className={`badge-stage ${p.stage?.toLowerCase() || 'opportunity'}`}>
                                            {p.stage || 'Opportunity'}
                                        </span>
                                    </td>
                                    <td><span className="badge-type">RFP</span></td>
                                    <td>$0.00</td>
                                    <td>1</td>
                                    <td className="td-actions">⋮</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div className="table-footer">
                        <div className="results-per-page">Results Per Page: <select><option>25</option></select></div>
                        <div className="pagination">1-25 of {filteredProjects.length} <span className="nav">‹ ›</span></div>
                    </div>
                </section>

                <ViewSelectionModal 
                    isOpen={showViewModal} 
                    onClose={() => setShowViewModal(false)}
                    onSelect={handleViewSelect}
                    projectName={selectedProject?.name}
                />

                {showCreateModal && (
                    <div className="modal-overlay">
                        <div className="modal-content">
                            <h2>Create New Project</h2>
                            <form onSubmit={handleCreate}>
                                <div className="form-group">
                                    <label>Project Name</label>
                                    <input type="text" required value={newProject.name} onChange={e => setNewProject({ ...newProject, name: e.target.value })} className="form-control" />
                                </div>
                                <div className="form-group">
                                    <label>Client Name</label>
                                    <input type="text" value={newProject.clientName} onChange={e => setNewProject({ ...newProject, clientName: e.target.value })} className="form-control" />
                                </div>
                                <div className="form-group">
                                    <label>Due Date</label>
                                    <input type="date" value={newProject.dueDate} onChange={e => setNewProject({ ...newProject, dueDate: e.target.value })} className="form-control" />
                                </div>
                                <div className="form-group">
                                    <label>Upload RFP File (Excel/PDF) - Optional</label>
                                    <input 
                                        type="file" 
                                        accept=".xlsx,.xls,.pdf,.docx"
                                        onChange={e => setRfpFile(e.target.files[0])} 
                                        className="form-control" 
                                    />
                                    {rfpFile && <small className="file-info">Selected: {rfpFile.name}</small>}
                                </div>
                                <div className="form-group">
                                    <label className="checkbox-label">
                                        <input 
                                            type="checkbox" 
                                            checked={newProject.autoSaveToLibrary} 
                                            onChange={e => setNewProject({ ...newProject, autoSaveToLibrary: e.target.checked })} 
                                        />
                                        Save answers to Content Library
                                    </label>
                                </div>
                                <div className="modal-actions">
                                    <button type="button" className="btn-cancel-modal" onClick={() => setShowCreateModal(false)}>Cancel</button>
                                    <button type="submit" className="btn-create-modal" disabled={loading}>
                                        {loading ? 'Processing...' : 'Create'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
};

export default Projects;
