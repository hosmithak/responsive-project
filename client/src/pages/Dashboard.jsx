import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import NavMenu from '../components/NavMenu';
import './Dashboard.css';

const Dashboard = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [stats, setStats] = useState({
        qaPairs: 0,
        activeProjects: 0,
        categoriesCount: 0,
        winRate: '—',
        avgResponseTime: '—'
    });
    const [isNavOpen, setIsNavOpen] = useState(false);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const token = localStorage.getItem('token');
                if (!token) return;
                const res = await axios.get('http://localhost:5000/api/stats', {
                    headers: { Authorization: `Bearer ${token}` }
                });
                setStats(res.data);
            } catch (err) {
                console.error('Failed to fetch dashboard stats', err);
            }
        };
        fetchStats();
    }, []);

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const handleFeatureClick = (e, feature) => {
        if (feature === 'Analytics') {
            e.preventDefault();
            alert(`${feature} module is coming soon! Focus on Projects, Content Library, and AI Chatbot for now.`);
        }
    };

    return (
        <div className="dashboard-wrapper">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />
            <aside className="sidebar">
                <div className="sidebar-logo" onClick={() => setIsNavOpen(!isNavOpen)}>
                    <span className="launcher-icon">⠿</span>
                    <span>⚡</span> Responsive
                </div>
                <nav className="sidebar-nav">
                    <a href="/dashboard" className="nav-item active">🏠 Dashboard</a>
                    <a href="/my-work" className="nav-item">🏠 My Work</a>
                    <a href="/projects" className="nav-item">📂 Projects</a>
                    <a href="/content" className="nav-item">📘 Content Library</a>
                    <a href="/rfp" className="nav-item">⚡ RFP Automation</a>
                    <a href="/reports" className="nav-item">📊 Reports</a>
                </nav>
                <div className="sidebar-footer">
                    <div className="user-info">
                        <div className="avatar">{user?.email?.[0]?.toUpperCase()}</div>
                        <div>
                            <p className="user-email">{user?.email}</p>
                            <span className="role-badge">{user?.role}</span>
                        </div>
                    </div>
                    <button className="logout-btn" onClick={handleLogout}>Sign Out</button>
                </div>
            </aside>

            <main className="main-content">
                <header className="page-header">
                    <h1>Dashboard</h1>
                    <p>Welcome back, <strong>{user?.email}</strong></p>
                </header>

                <div className="stats-grid">
                    <div className="stat-card">
                        <div className="stat-icon">📄</div>
                        <div>
                            <p className="stat-label">Active Projects</p>
                            <h3 className="stat-value">{stats.activeProjects}</h3>
                        </div>
                    </div>
                    <div className="stat-card">
                        <div className="stat-icon">📚</div>
                        <div>
                            <p className="stat-label">Q&A Pairs</p>
                            <h3 className="stat-value">{stats.qaPairs}</h3>
                        </div>
                    </div>
                    <div className="stat-card">
                        <div className="stat-icon">🏗️</div>
                        <div>
                            <p className="stat-label">Categories</p>
                            <h3 className="stat-value">{stats.categoriesCount}</h3>
                        </div>
                    </div>
                    <div className="stat-card">
                        <div className="stat-icon">📈</div>
                        <div>
                            <p className="stat-label">Avg. Completion</p>
                            <h3 className="stat-value">{stats.avgCompletion || '0'}%</h3>
                        </div>
                    </div>
                </div>

                <div className="empty-state">
                    <p className="empty-icon">🚀</p>
                    <h3>Ready to Respond?</h3>
                    <p>You have <strong>{stats.qaPairs}</strong> entries in your library ready to tackle your next RFP.</p>
                    <div className="dashboard-actions">
                        <button className="btn-primary" onClick={() => navigate('/content')}>📚 Manage Library</button>
                        <button className="btn-secondary" onClick={() => navigate('/chat')}>🤖 Ask AI Assistant</button>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default Dashboard;
