import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getWorkProjects } from '../services/workApi';
import GlobalLayout from '../components/GlobalLayout';
import './MyWork.css';

const MyWork = () => {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const [activeTab, setActiveTab] = useState('project'); 
    const [viewDate, setViewDate] = useState(new Date());

    useEffect(() => {
        fetchProjects();
    }, []);

    const fetchProjects = async () => {
        try {
            setLoading(true);
            const data = await getWorkProjects();
            setProjects(data);
            if (data.length > 0) setExpandedProjectId(data[0]._id);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleExpand = (id) => {
        setExpandedProjectId(expandedProjectId === id ? null : id);
    };

    const userName = user?.email?.split('@')[0]?.toUpperCase() || 'Ashish';

    const tabs = [
        { id: 'project', label: 'Project View' },
        { id: 'calendar', label: 'Calendar View' }
    ];

    const navigateToTask = (projectId, taskId) => {
        navigate(`/projects/${projectId}/answering?tab=TASKS&taskId=${taskId || ''}`);
    };

    // Calendar Logic
    const getCalendarDays = () => {
        const year = viewDate.getFullYear();
        const month = viewDate.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const days = [];
        const prevMonthLastDay = new Date(year, month, 0).getDate();
        for (let i = firstDay - 1; i >= 0; i--) {
            days.push({ day: prevMonthLastDay - i, currentMonth: false, date: new Date(year, month - 1, prevMonthLastDay - i) });
        }
        for (let i = 1; i <= daysInMonth; i++) {
            days.push({ day: i, currentMonth: true, date: new Date(year, month, i) });
        }
        const totalCells = 42; 
        const nextMonthDays = totalCells - days.length;
        for (let i = 1; i <= nextMonthDays; i++) {
            days.push({ day: i, currentMonth: false, date: new Date(year, month + 1, i) });
        }
        return days;
    };

    const changeMonth = (offset) => {
        setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + offset, 1));
    };

    const isToday = (date) => {
        const today = new Date();
        return date.getDate() === today.getDate() &&
            date.getMonth() === today.getMonth() &&
            date.getFullYear() === today.getFullYear();
    };

    const getProjectsForDate = (date) => {
        return projects.filter(p => {
            const pDate = new Date(p.createdAt); 
            return pDate.getDate() === date.getDate() &&
                pDate.getMonth() === date.getMonth() &&
                pDate.getFullYear() === date.getFullYear();
        });
    };

    return (
        <GlobalLayout 
            title={`Hi ${userName}!`}
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
        >
            <div className="mywork-refactored">
                {activeTab === 'project' ? (
                    <div className="mywork-split-layout">
                        {/* LEFT SECTION (70%) */}
                        <div className="mywork-left-panel">
                            {/* Filter Bar */}
                            <div className="mywork-filter-bar">
                                <div className="filter-group-inline">
                                    <select className="minimal-select"><option>All</option></select>
                                    <button className="filter-chip">Task Type <span className="count">6</span></button>
                                    <button className="filter-chip">Projects <span className="count">12</span></button>
                                    <button className="filter-chip">Project Type <span className="count">4</span></button>
                                    <button className="filter-chip">Content Type <span className="count">4</span></button>
                                </div>
                                <div className="overdue-toggle-wrap">
                                    <label className="switch-label">
                                        <input type="checkbox" />
                                        <span className="switch-text">Overdue Only</span>
                                    </label>
                                </div>
                            </div>

                            {/* Project Grouped List */}
                            <div className="grouped-project-list">
                                <div className="list-main-title">
                                    <span className="chevron-main">▼</span> Projects
                                </div>

                                {loading ? (
                                    <div className="loading-state">Loading your tasks...</div>
                                ) : (
                                    <div className="project-blocks">
                                        {projects.map((p) => (
                                            <div key={p._id} className={`project-block-card ${expandedProjectId === p._id ? 'is-expanded' : ''}`}>
                                                <div className="block-header" onClick={() => handleToggleExpand(p._id)}>
                                                    <span className="project-name-label">{p.name}</span>
                                                    <div className="block-status-info">
                                                        {p.completionPercentage < 100 && (
                                                            <div className="overdue-indicator-high">
                                                                <span className="overdue-circle">!</span> Overdue Items
                                                            </div>
                                                        )}
                                                        <span className="expand-arrow-icon">
                                                            {expandedProjectId === p._id ? '▲' : '▼'}
                                                        </span>
                                                    </div>
                                                </div>

                                                {expandedProjectId === p._id && (
                                                    <div className="block-content-tasks">
                                                        <div className="task-row-modern">
                                                            <div className="task-main-info">
                                                                <span 
                                                                    className="task-status-dot overdue"
                                                                    onClick={(e) => { e.stopPropagation(); navigateToTask(p._id, 'rfp-due'); }}
                                                                ></span>
                                                                <span 
                                                                    className="task-title-link"
                                                                    onClick={(e) => { e.stopPropagation(); navigateToTask(p._id, 'rfp-due'); }}
                                                                >
                                                                    RFP Submission Due
                                                                </span>
                                                            </div>
                                                            <div className="task-meta-info">
                                                                <span className="overdue-date-badge">! 2026-01-28</span>
                                                                <button className="add-subtask-btn">+</button>
                                                            </div>
                                                        </div>
                                                        <div className="task-row-modern">
                                                            <div className="task-main-info">
                                                                <span className="task-status-dot upcoming"></span>
                                                                <span className="task-title-link">Next task due 2026-04-26</span>
                                                            </div>
                                                            <div className="task-meta-info">
                                                                <button className="add-subtask-btn">+</button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* RIGHT SECTION (30%) */}
                        <div className="mywork-right-panel">
                            <div className="discussions-panel-card">
                                <h3 className="discussions-title">Discussions (0)</h3>
                                <div className="discussions-empty-state">
                                    <div className="empty-chat-icon">💬</div>
                                    <h4>No new conversations</h4>
                                    <p>When people mention you, the thread will appear here.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* Calendar View */
                    <div className="calendar-view-wrap">
                        <div className="calendar-header-controls">
                            <div className="cal-nav-btns">
                                <button onClick={() => changeMonth(-1)}>❮</button>
                                <button onClick={() => changeMonth(1)}>❯</button>
                                <button className="cal-today-btn" onClick={() => setViewDate(new Date())}>Today</button>
                            </div>
                            <div className="cal-title-display">
                                {viewDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                            </div>
                            <div className="cal-view-modes">
                                <button className="mode-tab active">Month</button>
                                <button className="mode-tab">Week</button>
                                <button className="mode-tab">Day</button>
                            </div>
                        </div>

                        <div className="calendar-modern-grid">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                                <div key={d} className="cal-day-name">{d}</div>
                            ))}
                            {getCalendarDays().map((d, index) => (
                                <div
                                    key={index}
                                    className={`cal-cell-item ${!d.currentMonth ? 'is-overflow' : ''} ${isToday(d.date) ? 'is-today' : ''}`}
                                >
                                    <span className="cal-day-num">{d.day}</span>
                                    <div className="cal-cell-events">
                                        {getProjectsForDate(d.date).map(p => (
                                            <div key={p._id} className="cal-event-item" title={p.name}>
                                                {p.name}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </GlobalLayout>
    );
};

export default MyWork;
