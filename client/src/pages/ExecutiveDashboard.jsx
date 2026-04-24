import { useState, useEffect } from 'react';
import axios from 'axios';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    PieChart, Pie, Cell
} from 'recharts';
import { Download, Filter, HelpCircle, MessageSquare } from 'lucide-react';
import NavMenu from '../components/NavMenu';
import './ExecutiveDashboard.css';

const ExecutiveDashboard = () => {
    const [isNavOpen, setIsNavOpen] = useState(false);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchStats();
    }, []);

    const fetchStats = async () => {
        try {
            const token = localStorage.getItem('token');
            const res = await axios.get('http://localhost:5000/api/reports/stats', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            setStats(res.data);
        } catch (err) {
            console.error('Failed to fetch stats:', err);
        } finally {
            setLoading(false);
        }
    };

    if (loading) return <div className="exec-loading">📊 Analyzing RFP data and generating reports...</div>;

    const timelineData = stats?.timelineData || [];
    const stageData = stats?.stageData || [];
    const typeData = stats?.projectTypeData || [];
    const summary = stats?.summary || {};
    const participationData = stats?.participationData || [];

    return (
        <div className="exec-dashboard-wrapper">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />

            <header className="exec-header">
                <div className="exec-header-left">
                    <button className="menu-trigger" onClick={() => setIsNavOpen(true)}>⠿</button>
                    <div className="branding-small">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                            <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#76bc21" />
                            <path d="M2 17L12 22L22 17" stroke="#76bc21" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="breadcrumb">Reports</span>
                    </div>
                </div>
                <div className="exec-header-center">
                    <h1>Executive Dashboard</h1>
                </div>
                <div className="exec-header-right">
                    <button className="header-action-btn secondary"><Download size={16} /> Export</button>
                    <button className="header-action-btn secondary"><Filter size={16} /> Filter</button>
                    <button className="header-action-btn ask-btn"><MessageSquare size={16} fill="white" /> Ask</button>
                    <button className="header-icon-btn"><HelpCircle size={18} /></button>
                </div>
            </header>

            <div className="stats-row">
                <div className="stat-unit">
                    <span className="stat-label">Projects</span>
                    <span className="stat-value">{summary.projects}</span>
                </div>
                <div className="stat-unit">
                    <span className="stat-label">Sections</span>
                    <span className="stat-value">{summary.sections}</span>
                </div>
                <div className="stat-unit">
                    <span className="stat-label">Questions</span>
                    <span className="stat-value">{summary.questions}</span>
                </div>
                <div className="stat-unit">
                    <span className="stat-label">Shortest</span>
                    <span className="stat-value">{summary.shortest}</span>
                </div>
                <div className="stat-unit">
                    <span className="stat-label">Longest</span>
                    <span className="stat-value">{summary.longest}</span>
                </div>
                <div className="stat-unit">
                    <span className="stat-label">Average</span>
                    <span className="stat-value">{summary.average}</span>
                </div>
            </div>

            <main className="dashboard-content">
                <section className="chart-section full-width">
                    <div className="chart-header">
                        <h2>Project Timeline</h2>
                        <div className="legend-custom">
                            <span className="legend-item"><span className="dot created"></span> Projects Created: {summary.projects}</span>
                            <span className="legend-item"><span className="dot completed"></span> Projects Completed: {stageData.find(s => s.name === 'Completed')?.value || 0}</span>
                        </div>
                    </div>
                    <div className="chart-box">
                        <ResponsiveContainer width="100%" height={300}>
                            <BarChart data={timelineData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                                <YAxis fontSize={12} tickLine={false} axisLine={false} />
                                <Tooltip />
                                <Bar dataKey="created" fill="#007bff" radius={[2, 2, 0, 0]} barSize={12} />
                                <Bar dataKey="completed" fill="#ff7a00" radius={[2, 2, 0, 0]} barSize={12} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </section>

                <div className="dashboard-row">
                    <section className="chart-section donut-section">
                        <h2>Project Stage</h2>
                        <div className="chart-box-donut">
                            <ResponsiveContainer width="100%" height={240}>
                                <PieChart>
                                    <Pie
                                        data={stageData}
                                        innerRadius={60}
                                        outerRadius={80}
                                        paddingAngle={5}
                                        dataKey="value"
                                    >
                                        {stageData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="donut-center">
                                <span className="donut-total">{summary.projects}</span>
                            </div>
                        </div>
                        <div className="stage-legend">
                            {stageData.map((s, i) => (
                                <div key={i} className="legend-row">
                                    <span className="dot" style={{ backgroundColor: s.color }}></span>
                                    <span className="label">{s.name} ({summary.projects > 0 ? Math.round((s.value / summary.projects) * 100) : 0}%)</span>
                                    <span className="val">{s.value}</span>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="chart-section donut-section">
                        <h2>Project Type</h2>
                        <div className="chart-box-donut">
                            <ResponsiveContainer width="100%" height={240}>
                                <PieChart>
                                    <Pie
                                        data={typeData}
                                        innerRadius={60}
                                        outerRadius={80}
                                        paddingAngle={5}
                                        dataKey="value"
                                    >
                                        {typeData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="donut-center">
                                <span className="donut-total">{summary.projects}</span>
                            </div>
                        </div>
                        <div className="stage-legend">
                            {typeData.map((s, i) => (
                                <div key={i} className="legend-row">
                                    <span className="dot" style={{ backgroundColor: s.color }}></span>
                                    <span className="label">{s.name} ({s.value}%)</span>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="chart-section part-section">
                        <h2>Top Project Participation</h2>
                        <div className="chart-box">
                            <ResponsiveContainer width="100%" height={240}>
                                <BarChart data={participationData} layout="horizontal">
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} />
                                    <YAxis hide />
                                    <Tooltip />
                                    <Bar dataKey="value" fill="#76bc21" radius={[4, 4, 0, 0]} label={{ position: 'top', fontSize: 10 }} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="participation-labels">
                            {participationData.map((d, i) => <span key={i} className="part-label" title={d.fullName}>{d.name}</span>)}
                        </div>
                    </section>
                </div>

                <div className="dashboard-row-bottom">
                    <section className="chart-section usage-section">
                        <h2>Content Library Usage</h2>
                        <div className="usage-content">
                            <h3>Answer Library & Past Project Usage</h3>
                            <div className="usage-indicator">
                                <span className="usage-dot"></span>
                                <span className="usage-text">AI Assistance. AI Used (63.8%) 9860</span>
                            </div>
                        </div>
                    </section>
                    <section className="chart-section usage-section">
                        <h2>Auto Respond Usage</h2>
                    </section>
                </div>
            </main>
        </div>
    );
};

export default ExecutiveDashboard;
