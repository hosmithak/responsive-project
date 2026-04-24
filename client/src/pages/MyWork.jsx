import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getWorkProjects } from '../services/workApi';
import NavMenu from '../components/NavMenu';
import './MyWork.css';

const MyWork = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const [activeTab, setActiveTab] = useState('project'); // 'project' or 'calendar'
    const [viewDate, setViewDate] = useState(new Date());
    const [isNavOpen, setIsNavOpen] = useState(false);

    useEffect(() => {
        fetchProjects();
    }, []);

    const fetchProjects = async () => {
        try {
            setLoading(true);
            const data = await getWorkProjects();
            setProjects(data);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleExpand = (id) => {
        setExpandedProjectId(expandedProjectId === id ? null : id);
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const userName = user?.email?.split('@')[0]?.toUpperCase() || 'USER';

    // Calendar Logic
    const getCalendarDays = () => {
        const year = viewDate.getFullYear();
        const month = viewDate.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        const days = [];
        // Previous month days
        const prevMonthLastDay = new Date(year, month, 0).getDate();
        for (let i = firstDay - 1; i >= 0; i--) {
            days.push({ day: prevMonthLastDay - i, currentMonth: false, date: new Date(year, month - 1, prevMonthLastDay - i) });
        }
        // Current month days
        for (let i = 1; i <= daysInMonth; i++) {
            days.push({ day: i, currentMonth: true, date: new Date(year, month, i) });
        }
        // Next month days
        const totalCells = 42; // 6 rows * 7 days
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
            const pDate = new Date(p.createdAt); // Using createdAt as placeholder for due date
            return pDate.getDate() === date.getDate() &&
                pDate.getMonth() === date.getMonth() &&
                pDate.getFullYear() === date.getFullYear();
        });
    };

    return (
        <div className="mywork-app-container">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />

            {/* Top Navigation Bar */}
            <header className="app-top-bar">
                <div className="top-left">
                    <div className="app-launcher" onClick={() => setIsNavOpen(!isNavOpen)}>⠿</div>
                    <div className="responsive-logo">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#76bc21" />
                            <path d="M2 17L12 22L22 17" stroke="#76bc21" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M2 12L12 17L22 12" stroke="#76bc21" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </div>
                    <div className="greeting">Hi {userName}!</div>
                </div>

                <div className="top-center">
                    <nav className="view-tabs">
                        <button
                            className={`view-tab ${activeTab === 'project' ? 'active' : ''}`}
                            onClick={() => setActiveTab('project')}
                        >
                            Project View
                        </button>
                        <button
                            className={`view-tab ${activeTab === 'calendar' ? 'active' : ''}`}
                            onClick={() => setActiveTab('calendar')}
                        >
                            Calendar View
                        </button>
                    </nav>
                </div>

                <div className="top-right">
                    <button className="icon-action" title="Search">🔍</button>
                    <button className="icon-action" title="Calendar">📅</button>
                    <button className="icon-action btn-ask">Ask</button>
                    <button className="icon-action" title="Notifications">🔔</button>
                    <button className="icon-action" title="Help">❓</button>
                    <div className="user-initials-avatar">{userName[0]}</div>
                </div>
            </header>

            <div className="mywork-layout-content">
                {/* Main Content Area */}
                <main className="projects-section">
                    {activeTab === 'project' ? (
                        <>
                            {/* Filter Bar */}
                            <div className="filter-shelf">
                                <div className="filter-group">
                                    <select className="filter-select"><option>All</option></select>
                                    <select className="filter-select"><option>Task Type</option></select>
                                    <select className="filter-select"><option>Projects</option></select>
                                    <select className="filter-select"><option>Project Type</option></select>
                                    <select className="filter-select"><option>Content Type</option></select>
                                </div>
                                <div className="filter-toggles">
                                    <label className="toggle-switch">
                                        <input type="checkbox" />
                                        <span className="slider"></span>
                                        <span className="toggle-label">Overdue Only</span>
                                    </label>
                                </div>
                            </div>

                            <div className="projects-listing">
                                <div className="listing-header">
                                    <span className="chevron-icon">▼</span> Projects
                                </div>

                                {loading ? (
                                    <div className="loading-projects">Loading workspace...</div>
                                ) : (
                                    <div className="project-items">
                                        {projects.map((p) => (
                                            <div key={p._id} className={`project-item-bar ${expandedProjectId === p._id ? 'expanded' : ''}`}>
                                                <div className="project-bar-header" onClick={() => handleToggleExpand(p._id)}>
                                                    <div className="project-name-group">
                                                        <span className="project-title">{p.name}</span>
                                                    </div>
                                                    <div className="project-status-group">
                                                        {p.completionPercentage < 100 && (
                                                            <span className="overdue-tag">
                                                                <span className="error-icon">!</span> Overdue Items
                                                            </span>
                                                        )}
                                                        <span className={`expand-arrow ${expandedProjectId === p._id ? 'up' : 'down'}`}>▼</span>
                                                    </div>
                                                </div>

                                                {expandedProjectId === p._id && (
                                                    <div className="project-bar-expanded">
                                                        <div className="task-item" onClick={() => navigate(`/projects/${p._id}`)}>
                                                            <div className="task-info">
                                                                <span className="task-bullet"></span>
                                                                <span className="task-name">RFP Submission Due</span>
                                                            </div>
                                                            <div className="task-deadline">
                                                                <span className="date-badge">📅 {new Date(p.createdAt).toLocaleDateString()}</span>
                                                                <span className="add-task-btn">+</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                        {projects.length === 0 && (
                                            <div className="empty-projects-state">
                                                No active projects in your workspace.
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="calendar-container">
                            <div className="calendar-controls">
                                <div className="calendar-nav">
                                    <button className="nav-btn" onClick={() => changeMonth(-1)}>❮</button>
                                    <button className="nav-btn" onClick={() => changeMonth(1)}>❯</button>
                                    <button className="today-btn" onClick={() => setViewDate(new Date())}>Today</button>
                                </div>
                                <div className="calendar-current-month">
                                    {viewDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                                </div>
                                <div className="calendar-view-modes">
                                    <button className="mode-btn active">Month</button>
                                    <button className="mode-btn">Week</button>
                                    <button className="mode-btn">Day</button>
                                </div>
                            </div>

                            <div className="calendar-grid">
                                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                                    <div key={d} className="calendar-day-label">{d}</div>
                                ))}
                                {getCalendarDays().map((d, index) => (
                                    <div
                                        key={index}
                                        className={`calendar-cell ${!d.currentMonth ? 'overflow' : ''} ${isToday(d.date) ? 'today' : ''}`}
                                    >
                                        <span className="day-number">{d.day}</span>
                                        <div className="cell-content">
                                            {getProjectsForDate(d.date).map(p => (
                                                <div key={p._id} className="calendar-event-dot" title={p.name}>
                                                    <span className="dot"></span>
                                                    <span className="event-label">{p.name}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </main>

                {/* Right Side Panel */}
                <aside className="discussions-panel">
                    <div className="panel-header">Discussions (0)</div>
                    <div className="panel-empty-state">
                        <div className="empty-discussion-icon">🗯️</div>
                        <h3>No new conversations</h3>
                        <p>When people mention you, the thread will appear here.</p>
                    </div>
                    <div className="sign-out-container">
                        <button onClick={handleLogout} className="logout-btn-minimal">Sign Out</button>
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default MyWork;
