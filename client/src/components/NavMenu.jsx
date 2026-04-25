import { useNavigate } from 'react-router-dom';
import './NavMenu.css';

const NavMenu = ({ isOpen, onClose }) => {
    const navigate = useNavigate();

    const menuItems = [
        { id: 'my-work', label: 'My Work', icon: '🏠', path: '/my-work', className: 'my-work' },
        { id: 'projects', label: 'Projects', icon: '📂', path: '/projects', className: 'projects' },
        { id: 'library', label: 'Content Library', icon: '📘', path: '/content', className: 'library' },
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
                                if (item.path !== '#') {
                                    navigate(item.path);
                                    onClose();
                                }
                            }}
                        >
                            <div className={`icon-wrapper ${item.className}`}>
                                {item.id === 'my-work' ? (
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                                        <polyline points="9 22 9 12 15 12 15 22" />
                                    </svg>
                                ) : (
                                    <span className="menu-icon">{item.icon}</span>
                                )}
                            </div>
                            <span className="menu-label">{item.label}</span>
                        </div>
                    ))}
                </div>
                <div className="nav-menu-footer">
                    <span style={{ opacity: 0.7 }}>Powered by</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <svg viewBox="0 0 32 32" fill="none" width="16" height="16">
                            <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                            <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                        <span className="brand-text">responsive</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default NavMenu;
