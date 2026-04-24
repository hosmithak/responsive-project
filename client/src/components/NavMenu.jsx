import { useNavigate } from 'react-router-dom';
import './NavMenu.css';

const NavMenu = ({ isOpen, onClose }) => {
    const navigate = useNavigate();

    const menuItems = [
        { id: 'my-work', label: 'My Work', icon: '🏠', path: '/my-work', color: '#e7f3ff', count: 0 },
        { id: 'projects', label: 'Projects', icon: '📂', path: '/projects', color: '#f0f4f9', count: 3, badgeColor: '#76bc21' },
        { id: 'library', label: 'Content Library', icon: '📘', path: '/content', color: '#f8f1ff', count: 0 },
        { id: 'rfp', label: 'RFP Automation', icon: '⚡', path: '/rfp', color: '#fff9e6', count: 0 },
        { id: 'reports', label: 'Reports', icon: '📊', path: '/reports', color: '#f0faff', count: 0 },
    ];

    if (!isOpen) return null;

    return (
        <div className="nav-menu-overlay" onClick={onClose}>
            <div className="nav-menu-container" onClick={e => e.stopPropagation()}>
                <div className="nav-menu-grid">
                    {menuItems.map(item => (
                        <div
                            key={item.id}
                            className="nav-menu-item"
                            onClick={() => {
                                navigate(item.path);
                                onClose();
                            }}
                        >
                            <div className="icon-wrapper" style={{ backgroundColor: item.color }}>
                                <span className="menu-icon">{item.icon}</span>
                                {item.count > 0 && (
                                    <div className="menu-badge" style={{ backgroundColor: item.badgeColor || '#ff4d4f' }}>
                                        {item.count}
                                    </div>
                                )}
                            </div>
                            <span className="menu-label">{item.label}</span>
                        </div>
                    ))}
                </div>
                <div className="nav-menu-footer">
                    Powered by <span className="brand-text">responsive</span>
                </div>
            </div>
        </div>
    );
};

export default NavMenu;
