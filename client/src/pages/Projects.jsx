import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getProjects } from '../services/projectApi';
import GlobalLayout from '../components/GlobalLayout';
import ViewSelectionModal from '../components/ViewSelectionModal';
import './Projects.css';

const Projects = () => {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showViewModal, setShowViewModal] = useState(false);
    const [selectedProject, setSelectedProject] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTab, setActiveTab] = useState('active');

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

    const handleProjectClick = (project) => {
        setSelectedProject(project);
        setShowViewModal(true);
    };

    const handleViewSelect = (mode) => {
        navigate(`/projects/${selectedProject._id}/${mode}`);
        setShowViewModal(false);
    };

    const filteredProjects = projects.filter(p => {
        let statusMatch = false;
        if (activeTab === 'active') statusMatch = p.status === 'ACTIVE';
        else if (activeTab === 'archived') statusMatch = p.status === 'ARCHIVED';
        else if (activeTab === 'trash') statusMatch = p.status === 'TRASH';

        const searchMatch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.clientName || '').toLowerCase().includes(searchQuery.toLowerCase());
        return statusMatch && searchMatch;
    });

    const summaryProjects = projects.filter(p => p.status === 'ACTIVE').slice(0, 8);

    const tabs = [
        { id: 'active', label: `Active Projects (${projects.filter(p => p.status === 'ACTIVE').length})` },
        { id: 'archived', label: `Archived (${projects.filter(p => p.status === 'ARCHIVED').length})` },
        { id: 'trash', label: `Trash (0)` }
    ];

    const getProgressColor = (percent) => {
        if (percent >= 80) return '#76bc21'; // Green
        if (percent >= 40) return '#f97316'; // Orange
        return '#94a3b8'; // Grey
    };

    if (loading) return <div className="loading">Loading projects...</div>;

    return (
        <GlobalLayout 
            title="Projects" 
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
        >
            <div className="projects-refactored">
                {/* Header Actions */}
                <div className="projects-top-bar">
                    <div className="top-bar-right">
                        <div className="search-container">
                            <span className="search-icon">🔍</span>
                            <input 
                                type="text" 
                                placeholder="Search" 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            <button className="filter-btn">⚙️</button>
                        </div>
                        <button className="btn-new-primary" onClick={() => navigate('/projects/create')}>
                            <span className="plus">+</span> New Project
                        </button>
                    </div>
                </div>

                {/* Summary Cards */}
                {activeTab === 'active' && (
                    <div className="projects-summary-scroll">
                        {summaryProjects.map(p => (
                            <div key={p._id} className="summary-card" onClick={() => handleProjectClick(p)}>
                                <div className="card-top">
                                    <span className="project-title">{p.name}</span>
                                </div>
                                <div className={`card-status ${p.answeredCount === p.questionCount ? 'completed' : 'current'}`}>
                                    {p.answeredCount === p.questionCount ? 'Completed' : 'Current'}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Main Table */}
                <div className="projects-table-container">
                    <table className="projects-saas-table">
                        <thead>
                            <tr>
                                <th>Project Name</th>
                                <th>Questions Answered</th>
                                <th>Completion %</th>
                                <th>Project Due Date</th>
                                <th>Client Name</th>
                                <th>Project Stage</th>
                                <th>Project Type</th>
                                <th>Project Value</th>
                                <th>Sections</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredProjects.map(p => {
                                const percent = p.questionCount > 0 ? Math.round((p.answeredCount / p.questionCount) * 100) : 0;
                                return (
                                    <tr key={p._id} onClick={() => handleProjectClick(p)}>
                                        <td className="col-name">
                                            <div className="name-cell">
                                                <span className="doc-icon">📄</span>
                                                <span className="name-text">{p.name}</span>
                                            </div>
                                        </td>
                                        <td className="col-answered">
                                            <div className="answered-wrap">
                                                <span>{p.answeredCount || 0}/{p.questionCount || 0}</span>
                                                <div className="mini-progress-bg">
                                                    <div 
                                                        className="mini-progress-fill" 
                                                        style={{ 
                                                            width: `${percent}%`,
                                                            backgroundColor: getProgressColor(percent)
                                                        }}
                                                    ></div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="col-percent">
                                            <div className="percent-wrap">
                                                <span className="percent-text">{percent}%</span>
                                                <div className="bar-bg">
                                                    <div 
                                                        className="bar-fill" 
                                                        style={{ 
                                                            width: `${percent}%`,
                                                            backgroundColor: getProgressColor(percent)
                                                        }}
                                                    ></div>
                                                </div>
                                            </div>
                                        </td>
                                        <td>{p.dueDate ? new Date(p.dueDate).toLocaleDateString() : 'N/A'}</td>
                                        <td>{p.clientName || 'N/A'}</td>
                                        <td>
                                            <span className={`stage-badge ${p.stage?.toLowerCase() || 'opportunity'}`}>
                                                {p.stage || 'Opportunity'}
                                            </span>
                                        </td>
                                        <td>
                                            <span className="type-badge">
                                                {p.type || 'RFP'}
                                            </span>
                                        </td>
                                        <td>${(p.value || 0).toLocaleString()}</td>
                                        <td>{p.sections || 1}</td>
                                        <td className="col-actions">⋮</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                <div className="projects-pagination">
                    <div className="rows-per-page">
                        <span>Results Per Page:</span>
                        <select>
                            <option>25</option>
                            <option>50</option>
                            <option>100</option>
                        </select>
                    </div>
                    <div className="page-info">
                        1-{Math.min(filteredProjects.length, 25)} of {filteredProjects.length}
                        <div className="nav-arrows">
                            <button disabled>‹</button>
                            <button disabled>›</button>
                        </div>
                    </div>
                </div>

                <ViewSelectionModal 
                    isOpen={showViewModal} 
                    onClose={() => setShowViewModal(false)}
                    onSelect={handleViewSelect}
                    projectName={selectedProject?.name}
                />
            </div>
        </GlobalLayout>
    );
};

export default Projects;

