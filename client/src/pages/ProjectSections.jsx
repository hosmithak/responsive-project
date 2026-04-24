import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail } from '../services/projectApi';
import './ProjectSections.css';

const ProjectSections = () => {
    const { id } = useParams();
    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchData();
    }, [id]);

    const fetchData = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            setQuestions(data.questions || []);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    // Group questions by section
    const sectionGroups = questions.reduce((acc, q) => {
        const secName = q.section || 'General';
        if (!acc[secName]) {
            acc[secName] = { name: secName, total: 0, answered: 0 };
        }
        acc[secName].total += 1;
        if (q.status === 'COMPLETED') acc[secName].answered += 1;
        return acc;
    }, {});

    const sections = Object.values(sectionGroups).map((sec, idx) => ({
        id: idx + 1,
        name: sec.name,
        answered: `${sec.answered}/${sec.total}`,
        progress: Math.round((sec.answered / sec.total) * 100),
        status: sec.answered === sec.total ? 'completed' : 'pending'
    }));

    if (loading) return <div>Loading Sections...</div>;

    return (
        <ProjectLayout project={project}>
            <div className="sections-view-container">
                <div className="sections-toolbar">
                    <div className="toolbar-left">
                        <h2>Sections ({sections.length}) <span className="icon">📊</span></h2>
                    </div>
                    <div className="toolbar-right">
                        <button className="btn-tool"><span className="icon">📤</span> Export</button>
                        <button className="btn-tool active"><span className="icon">👥</span> All Sections</button>
                        <button className="btn-tool purple"><span className="icon">✨</span> Quality Check</button>
                        <button className="btn-icon-tool">⛶</button>
                    </div>
                </div>

                <div className="sections-table-container">
                    <table className="sections-table">
                        <thead>
                            <tr>
                                <th className="col-name"># Section Name</th>
                                <th className="col-user">Authors</th>
                                <th className="col-user">Reviewers</th>
                                <th className="col-user">Guests</th>
                                <th className="col-answered">Answered</th>
                                <th className="col-reviewed">Questions Reviewed</th>
                                <th className="col-status">Status</th>
                                <th className="col-menu"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {sections.length === 0 ? (
                                <tr><td colSpan="8" style={{ textAlign: 'center', padding: '2rem' }}>No sections found.</td></tr>
                            ) : (
                                sections.map((sec, idx) => (
                                    <tr key={sec.id}>
                                        <td className="col-name">{idx + 1}. {sec.name}</td>
                                        <td className="col-user">-</td>
                                        <td className="col-user">-</td>
                                        <td className="col-user">-</td>
                                        <td className="col-answered">
                                            <div className="progress-cell">
                                                <span className="text">{sec.answered}</span>
                                                <div className="progress-bg">
                                                    <div 
                                                        className="progress-fill" 
                                                        style={{ 
                                                            width: `${sec.progress}%`,
                                                            background: sec.progress === 100 ? '#10b981' : '#f59e0b'
                                                        }}
                                                    ></div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="col-reviewed">0/0</td>
                                        <td className="col-status">
                                            {sec.status === 'completed' ? (
                                                <span className="status-icon completed">✅</span>
                                            ) : (
                                                <span className="status-icon pending">⏳</span>
                                            )}
                                        </td>
                                        <td className="col-menu">⋮</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectSections;
