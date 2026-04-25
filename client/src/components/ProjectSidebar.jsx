import React from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import './ProjectSidebar.css';

const ProjectSidebar = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();

    const menuItems = [
        { id: 'about', label: 'About', icon: 'ℹ️', path: `/projects/${id}/about` },
        { id: 'sections', label: 'Sections', icon: '🗂️', path: `/projects/${id}/sections` },
        { id: 'answering', label: 'Answering Page', icon: '📝', path: `/projects/${id}/answering` },
        { id: 'export', label: 'Export', icon: '📤', path: `/projects/${id}/export` },
        { id: 'dashboard', label: 'Dashboard', icon: '📊', path: `/projects/${id}/dashboard` },
        { id: 'team', label: 'Team', icon: '👥', path: `/projects/${id}/team` },
        { id: 'documents', label: 'Documents', icon: '📄', path: `/projects/${id}/documents` },
    ];

    return (
        <aside className="project-sidebar">
            <div className="sidebar-menu">
                {menuItems.map(item => {
                    const isActive = location.pathname === item.path;
                    return (
                        <div 
                            key={item.id}
                            className={`sidebar-item ${isActive ? 'active' : ''}`}
                            onClick={() => navigate(item.path)}
                        >
                            <span className="item-icon">{item.icon}</span>
                            <span className="item-label">{item.label}</span>
                        </div>
                    );
                })}
            </div>
        </aside>
    );
};

export default ProjectSidebar;
