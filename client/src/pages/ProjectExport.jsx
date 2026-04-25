import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail } from '../services/projectApi';
import API from '../api/axios';
import './ProjectExport.css';

const ProjectExport = () => {
    const { id } = useParams();
    const [project, setProject] = useState(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        fetchProject();
    }, [id]);

    const fetchProject = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleDownload = async () => {
        setExporting(true);
        try {
            const response = await API.get(`/projects/${id}/export`, {
                responseType: 'blob'
            });
            
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `${project.name.replace(/\s+/g, '_')}_export.zip`);
            document.body.appendChild(link);
            link.click();
            link.remove();
        } catch (err) {
            alert('Export failed');
        } finally {
            setExporting(false);
        }
    };

    if (loading) return <ProjectLayout project={null}><div>Loading...</div></ProjectLayout>;

    const exportPackages = [
        {
            id: '1',
            name: project.name,
            status: 'Completed',
            type: 'Source',
            requestedBy: project.createdBy?.email || 'ashish.kumar@darwinbox.in',
            requestedDate: new Date(project.createdAt).toLocaleString(),
            size: '3.06 MB'
        }
    ];

    return (
        <ProjectLayout project={project}>
            <div className="export-page">
                <header className="export-header">
                    <h2>Export Responses</h2>
                    <button className="btn-new-export" onClick={handleDownload} disabled={exporting}>
                        {exporting ? 'Generating...' : 'New Export Package'}
                    </button>
                </header>

                <div className="export-table-container">
                    <table className="export-table">
                        <thead>
                            <tr>
                                <th style={{ width: 40 }}><input type="checkbox" /></th>
                                <th>Package Name</th>
                                <th>Action</th>
                                <th>Status</th>
                                <th>Export Type</th>
                                <th>Requested by</th>
                                <th>Requested Date</th>
                                <th>Size</th>
                            </tr>
                        </thead>
                        <tbody>
                            {exportPackages.map(pkg => (
                                <tr key={pkg.id}>
                                    <td><input type="checkbox" /></td>
                                    <td className="pkg-name">
                                        <span className="folder-icon">📁</span>
                                        {pkg.name}
                                    </td>
                                    <td>
                                        <button className="btn-download" onClick={handleDownload}>
                                            📥 Download
                                        </button>
                                    </td>
                                    <td><span className="status-badge completed">{pkg.status}</span></td>
                                    <td>{pkg.type}</td>
                                    <td className="user-cell">
                                        <div className="user-avatar">AS</div>
                                        {pkg.requestedBy}
                                    </td>
                                    <td>{pkg.requestedDate}</td>
                                    <td>{pkg.size}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectExport;
