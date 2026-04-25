import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import GlobalLayout from '../components/GlobalLayout';
import './Dashboard.css';

const Dashboard = () => {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [stats, setStats] = useState({
        qaPairs: 0,
        activeProjects: 0,
        categoriesCount: 0,
        winRate: '—',
        avgResponseTime: '—'
    });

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

    return (
        <GlobalLayout 
            title="Dashboard" 
            subtitle={`Welcome back, ${user?.email?.split('@')[0] || 'User'}`}
        >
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
        </GlobalLayout>
    );
};

export default Dashboard;
