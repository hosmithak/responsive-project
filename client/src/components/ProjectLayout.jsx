import React from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import './ProjectLayout.css';

const ProjectLayout = ({ project, children }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { id } = useParams();

    const currentTab = location.pathname.split('/').pop();
    const isDashboard = currentTab === 'dashboard';
    const isSections = currentTab === 'sections';
    const isAnswering = currentTab === 'answering';

    if (!project) return <div className="loading-container">Loading Project Context...</div>;

    return (
        <div className="project-view-container">
            <header className="project-view-header">
                <div className="header-top-row">
                    <div className="breadcrumb-nav">
                        <span className="bc-item" onClick={() => navigate('/projects')}>Projects</span>
                        <span className="bc-separator">/</span>
                        <span className="bc-item active">{project.name}</span>
                        <span className="bc-separator">/</span>
                        <span className="bc-sub-item">{currentTab.charAt(0).toUpperCase() + currentTab.slice(1)}</span>
                    </div>
                    <div className="header-status-group">
                        <div className="status-item date">
                            <span className="icon">📅</span>
                            <span className="label">{new Date(project.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                        </div>
                        <div className="status-item progress answered">
                            <span className="label">ANSWERED</span>
                            <span className="value">
                                {project.questionCount > 0 ? Math.round((project.answeredCount / project.questionCount) * 100) : '0'}%
                            </span>
                        </div>
                        <div className="status-item progress reviewed">
                            <span className="label">REVIEWED</span>
                            <span className="value">0%</span>
                        </div>
                        <button className="btn-menu">⋮ Menu</button>
                        <button className="btn-ask-ai" onClick={() => navigate('/chat')}>
                            <span className="sparkle">✨</span> Ask
                        </button>
                        <div className="header-icons">
                            <span className="h-icon">❓</span>
                            <span className="h-icon">🔔</span>
                            <div className="h-profile">AS</div>
                        </div>
                    </div>
                </div>
                <div className="project-nav-tabs">
                    <button 
                        className={`nav-tab ${isDashboard ? 'active' : ''}`}
                        onClick={() => navigate(`/projects/${id}/dashboard`)}
                    >
                        Dashboard
                    </button>
                    <button 
                        className={`nav-tab ${isSections ? 'active' : ''}`}
                        onClick={() => navigate(`/projects/${id}/sections`)}
                    >
                        Sections
                    </button>
                    <button 
                        className={`nav-tab ${isAnswering ? 'active' : ''}`}
                        onClick={() => navigate(`/projects/${id}/answering`)}
                    >
                        Answering Page
                    </button>
                </div>
            </header>
            <div className="project-view-content">
                {children}
            </div>
        </div>
    );
};

export default ProjectLayout;
