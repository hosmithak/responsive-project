import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail } from '../services/projectApi';
import './ProjectDashboard.css';

const ProjectDashboard = () => {
    const { id } = useParams();
    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeChartTab, setActiveChartTab] = useState('sections');
    const [activeAuthorTab, setActiveAuthorTab] = useState('authors');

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

    if (loading) return <div className="pd-loading">Loading Dashboard...</div>;

    const total = questions.length;
    const answered = questions.filter(q => q.status === 'COMPLETED').length;
    const flagged = questions.filter(q => q.isFlagged).length;
    const percentAnswered = total > 0 ? Math.round((answered / total) * 100) : 0;

    const sectionsSummaryData = [
        { name: 'Not Started', value: questions.filter(q => q.status === 'UNASSIGNED').length, color: '#94a3b8' },
        { name: 'In Progress', value: questions.filter(q => q.status === 'IN_PROGRESS').length, color: '#3b82f6' },
        { name: 'Pending Review', value: questions.filter(q => q.status === 'REVIEWED').length, color: '#f59e0b' },
        { name: 'Completed', value: answered, color: '#10b981' }
    ];

    const flaggedData = [
        { name: 'Not Flagged', value: total - flagged, color: '#e2e8f0' },
        { name: 'Flagged', value: flagged, color: '#ef4444' }
    ];

    return (
        <ProjectLayout project={project}>
            <div className="pd-view">
                <header className="pd-header">
                    <div className="header-left-title">
                        <h2>Project Dashboard</h2>
                    </div>
                    <div className="header-right-badges">
                        <div className="badge date"><span className="icon">📅</span> Mar 31</div>
                        <div className="badge progress">
                            <span className="lbl">ANSWERED</span>
                            <span className="val">{percentAnswered}%</span>
                        </div>
                    </div>
                </header>

                <div className="pd-metrics-row">
                    <div className="pd-metric-card">
                        <div className="metric-content">
                            <span className="value">{new Date(project.dueDate).toLocaleDateString('en-CA')}</span>
                            <span className="label">Project Due Date</span>
                        </div>
                        <div className="metric-icon calendar">📅</div>
                    </div>
                    <div className="pd-metric-card">
                        <div className="metric-content">
                            <span className="value">{project.members?.length || 2}</span>
                            <span className="label">Team Members</span>
                        </div>
                        <div className="metric-icon members">👥</div>
                    </div>
                    <div className="pd-metric-card">
                        <div className="metric-content">
                            <span className="value">{total - answered}</span>
                            <span className="label">Pending Tasks</span>
                        </div>
                        <div className="metric-icon tasks">📋</div>
                    </div>
                    <div className="pd-metric-card">
                        <div className="metric-content">
                            <span className="value">00:05:35</span>
                            <span className="label">Hours Spent</span>
                        </div>
                        <div className="metric-icon clock">⏱️</div>
                    </div>
                </div>

                <div className="pd-charts-grid">
                    <div className="pd-chart-card">
                        <div className="chart-tabs">
                            <button className={activeChartTab === 'sections' ? 'active' : ''} onClick={() => setActiveChartTab('sections')}>Sections Summary</button>
                            <button className={activeChartTab === 'questions' ? 'active' : ''} onClick={() => setActiveChartTab('questions')}>Questions Summary</button>
                        </div>
                        <div className="chart-body">
                            <div className="chart-main">
                                <ResponsiveContainer width="100%" height={180}>
                                    <PieChart>
                                        <Pie data={sectionsSummaryData} innerRadius={65} outerRadius={80} paddingAngle={2} dataKey="value" startAngle={90} endAngle={450}>
                                            {sectionsSummaryData.map((entry, index) => <Cell key={index} fill={entry.color} />)}
                                        </Pie>
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="chart-center-label">
                                    <span className="big-num">1</span>
                                </div>
                            </div>
                            <div className="chart-detailed-legend">
                                {sectionsSummaryData.map(item => (
                                    <div key={item.name} className="legend-row">
                                        <span className="dot" style={{ background: item.color }}></span>
                                        <span className="name">{item.name} ({item.value} Sections)</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="pd-chart-card">
                        <div className="chart-tabs">
                            <button className={activeAuthorTab === 'authors' ? 'active' : ''} onClick={() => setActiveAuthorTab('authors')}>Authors</button>
                            <button className={activeAuthorTab === 'reviewers' ? 'active' : ''} onClick={() => setActiveAuthorTab('reviewers')}>Reviewers</button>
                            <button className={activeAuthorTab === 'guests' ? 'active' : ''} onClick={() => setActiveAuthorTab('guests')}>Guests</button>
                            <div className="flex-spacer"></div>
                            <select className="mini-select"><option>All</option></select>
                            <select className="mini-select"><option>By Question</option></select>
                        </div>
                        <div className="authors-table-empty">
                            <p>No data available.</p>
                        </div>
                    </div>
                </div>

                <div className="pd-bottom-grid">
                    <div className="pd-bottom-card">
                        <div className="card-top-title">Flagged Questions</div>
                        <div className="chart-main sm">
                            <ResponsiveContainer width="100%" height={140}>
                                <PieChart>
                                    <Pie data={flaggedData} innerRadius={55} outerRadius={70} dataKey="value" startAngle={90} endAngle={450}>
                                        <Cell fill="#e2e8f0" /><Cell fill="#ef4444" />
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="chart-center-label">
                                <span className="mid-num">{flagged}</span>
                                <span className="sub-lbl">Questions Flagged</span>
                            </div>
                        </div>
                        <div className="flagged-legend-simple">
                            <div className="leg-item"><span className="dot grey"></span> Not Flagged ({total - flagged} Questions)</div>
                            <div className="leg-item"><span className="dot red"></span> Flagged ({flagged} Questions)</div>
                        </div>
                    </div>

                    <div className="pd-bottom-card">
                        <div className="card-top-title">Task Summary</div>
                        <div className="summary-tiles">
                            <div className="tile red"><span className="num">0</span><span className="lbl">Overdue</span></div>
                            <div className="tile blue"><span className="num">0</span><span className="lbl">Upcoming</span></div>
                            <div className="tile green"><span className="num">1</span><span className="lbl">Completed</span></div>
                        </div>
                        <div className="task-mini-rows">
                            <div className="tm-row"><span>1</span><span>Project Tasks</span><div className="user-initials">AM</div><div className="mail-icon">✉</div></div>
                            <div className="tm-row"><span>0</span><span>Author Tasks</span><div className="mail-icon">✉</div></div>
                            <div className="tm-row"><span>0</span><span>Review Tasks</span><div className="mail-icon">✉</div></div>
                        </div>
                    </div>

                    <div className="pd-bottom-card">
                        <div className="card-top-title">Recent Activities <span className="view-all-link">View All</span></div>
                        <div className="activities-list">
                            <div className="act-item">
                                <div className="user-avatar-circle green">RR</div>
                                <div className="act-details">
                                    <p className="act-user">Riya Rashi</p>
                                    <p className="act-text">Project : Project Status Changed to Completed</p>
                                    <span className="act-time">6 months ago</span>
                                </div>
                            </div>
                            <div className="act-item">
                                <div className="user-avatar-circle grey">RR</div>
                                <div className="act-details">
                                    <p className="act-user">Riya Rashi</p>
                                    <p className="act-text">Sections : In Progress - Solution Architecture Requirements</p>
                                    <span className="act-time">a year ago</span>
                                </div>
                            </div>
                            <div className="act-item">
                                <div className="user-avatar-circle grey">RR</div>
                                <div className="act-details">
                                    <p className="act-user">Riya Rashi</p>
                                    <p className="act-text">Files : Added - BCP Backup, Business Continuity and Disaster Plan...</p>
                                    <span className="act-time">a year ago</span>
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
