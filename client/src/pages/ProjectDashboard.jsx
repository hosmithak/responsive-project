import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail } from '../services/projectApi';
import './ProjectDashboard.css';

const ProjectDashboard = () => {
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

    if (loading) return <div>Loading Dashboard...</div>;

    const total = project.questionCount || 0;
    const answered = project.answeredCount || 0;
    const notAnswered = total - answered;

    const questionsStats = [
        { name: 'Answered', value: answered, color: '#10b981' },
        { name: 'Not Answered', value: notAnswered, color: '#e2e8f0' }
    ];

    const authorsData = [
        { name: 'Author', Answered: answered, 'Not Answered': notAnswered }
    ];

    return (
        <ProjectLayout project={project}>
            <div className="dashboard-grid">
                {/* Top Metrics Row */}
                <div className="metrics-row">
                    <div className="metric-card">
                        <div className="metric-icon calendar">📅</div>
                        <div className="metric-info">
                            <span className="value">{new Date(project.dueDate).toLocaleDateString()}</span>
                            <span className="label">Project Due Date</span>
                        </div>
                    </div>
                    <div className="metric-card">
                        <div className="metric-icon members">👥</div>
                        <div className="metric-info">
                            <span className="value">{project.members?.length || 1}</span>
                            <span className="label">Team Members</span>
                        </div>
                    </div>
                    <div className="metric-card">
                        <div className="metric-icon tasks">📋</div>
                        <div className="metric-info">
                            <span className="value">{notAnswered}</span>
                            <span className="label">Pending Questions</span>
                        </div>
                    </div>
                    <div className="metric-card">
                        <div className="metric-icon clock">⏱️</div>
                        <div className="metric-info">
                            <span className="value">Active</span>
                            <span className="label">Project Status</span>
                        </div>
                    </div>
                </div>

                {/* Middle Charts Row */}
                <div className="charts-row">
                    <div className="chart-card sections-summary">
                        <div className="card-header">
                            <span className="active">Questions Summary</span>
                        </div>
                        <div className="chart-container-ring">
                            <ResponsiveContainer width="100%" height={200}>
                                <PieChart>
                                    <Pie
                                        data={questionsStats}
                                        innerRadius={60}
                                        outerRadius={80}
                                        paddingAngle={5}
                                        dataKey="value"
                                    >
                                        {questionsStats.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="ring-center-text">{total}</div>
                        </div>
                        <div className="chart-legend-grid">
                            {questionsStats.map(item => (
                                <div key={item.name} className="legend-item">
                                    <span className="dot" style={{ background: item.color }}></span>
                                    {item.name} ({item.value})
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="chart-card authors-performance">
                        <div className="card-header">
                            <span className="active">Performance</span>
                        </div>
                        <ResponsiveContainer width="100%" height={250}>
                            <BarChart data={authorsData}>
                                <XAxis dataKey="name" />
                                <YAxis />
                                <Tooltip />
                                <Legend verticalAlign="top" align="right" iconType="circle" />
                                <Bar dataKey="Answered" fill="#10b981" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="Not Answered" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Bottom Row */}
                <div className="bottom-row">
                    <div className="chart-card flagged-summary">
                        <div className="card-header">Flagged Questions</div>
                        <div className="chart-container-ring">
                            <ResponsiveContainer width="100%" height={180}>
                                <PieChart>
                                    <Pie
                                        data={[{ name: 'Not Flagged', value: total, color: '#94a3b8' }]}
                                        innerRadius={50}
                                        outerRadius={70}
                                        dataKey="value"
                                    >
                                        <Cell fill="#94a3b8" />
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="ring-center-text small">0</div>
                        </div>
                    </div>

                    <div className="task-summary-card">
                        <div className="card-header">Project Overview</div>
                        <div className="task-stats">
                            <div className="t-stat overdue">
                                <span className="val">{notAnswered}</span>
                                <span className="lbl">Remaining</span>
                            </div>
                            <div className="t-stat completed">
                                <span className="val">{answered}</span>
                                <span className="lbl">Completed</span>
                            </div>
                        </div>
                        <div className="task-list">
                            <div className="task-item">
                                <span className="num">1</span>
                                <span className="title">Automated RFP Extraction</span>
                                <span className="user-badge sc">AI</span>
                            </div>
                        </div>
                    </div>

                    <div className="activities-card">
                        <div className="card-header">Recent Activities</div>
                        <div className="activity-list">
                            <div className="activity-item">
                                <div className="user-initials">AI</div>
                                <div className="activity-content">
                                    <p className="act-text"><strong>System</strong></p>
                                    <p className="act-desc">Extracted {total} questions from RFP file</p>
                                    <span className="act-time">Just now</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectDashboard;
