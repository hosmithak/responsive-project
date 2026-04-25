import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NavMenu from './NavMenu';
import ProjectSidebar from './ProjectSidebar';
import './GlobalLayout.css';

const GlobalLayout = ({ children, title, subtitle, tabs = [], activeTab, onTabChange, showSidebar = false }) => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [isNavOpen, setIsNavOpen] = useState(false);

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const mainNavItems = [
        { label: 'Dashboard', path: '/dashboard' },
        { label: 'My Work', path: '/my-work' },
        { label: 'Projects', path: '/projects' },
        { label: 'Content Library', path: '/content' },
    ];

    return (
        <div className="global-layout">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />
            
            <header className="global-header">
                <div className="header-left">
                    <div className="header-logo" onClick={() => navigate('/dashboard')}>
                        <svg viewBox="0 0 32 32" fill="none" width="28" height="28">
                            <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                            <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                        <span className="brand-name">responsive</span>
                    </div>
                </div>

                <div className="header-right">
                    <div className="header-icons">
                        <button className="h-icon">❓</button>
                        <button className="h-icon">🔔</button>
                    </div>
                    <div className="user-profile">
                        <div className="avatar">{user?.email?.[0]?.toUpperCase()}</div>
                        <div className="user-details">
                            <p className="user-email">{user?.email}</p>
                            <button className="logout-link" onClick={handleLogout}>Sign Out</button>
                        </div>
                    </div>
                </div>
            </header>

            {tabs.length > 0 && (
                <div className="tabs-bar">
                    <div className="tabs-container">
                        {tabs.map(tab => (
                            <button
                                key={tab.id}
                                className={`tab-item ${activeTab === tab.id ? 'active' : ''}`}
                                onClick={() => onTabChange(tab.id)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className={`layout-body-wrapper ${showSidebar ? 'with-sidebar' : ''}`}>
                {showSidebar && <ProjectSidebar />}
                
                <main className="global-content">
                    {(title || subtitle) && (
                        <div className="content-header">
                            <div>
                                {title && <h1>{title}</h1>}
                                {subtitle && <p className="subtitle">{subtitle}</p>}
                            </div>
                        </div>
                    )}
                    {children}
                </main>
            </div>

            {/* Bottom-left Floating Launcher - ONLY WAY TO NAVIGATE */}
            <div className="floating-launcher" onClick={() => setIsNavOpen(!isNavOpen)}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="4" height="4" />
                    <rect x="10" y="3" width="4" height="4" />
                    <rect x="17" y="3" width="4" height="4" />
                    <rect x="3" y="10" width="4" height="4" />
                    <rect x="10" y="10" width="4" height="4" />
                    <rect x="17" y="10" width="4" height="4" />
                    <rect x="3" y="17" width="4" height="4" />
                    <rect x="10" y="17" width="4" height="4" />
                    <rect x="17" y="17" width="4" height="4" />
                </svg>
            </div>
        </div>
    );
};

export default GlobalLayout;
