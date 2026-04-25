import React, { useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import GlobalLayout from './GlobalLayout';
import './ProjectLayout.css';

const ProjectLayout = ({ project, children }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { id } = useParams();

    if (!project) return <div className="loading-container">Loading Project Context...</div>;

    // We use GlobalLayout as the base, and tell it to show the internal sidebar
    return (
        <GlobalLayout 
            showSidebar={true}
            title={project.name}
            subtitle={`Project ID: ${id.slice(-6).toUpperCase()}`}
        >
            <div className="project-internal-content">
                {children}
            </div>
        </GlobalLayout>
    );
};

export default ProjectLayout;
