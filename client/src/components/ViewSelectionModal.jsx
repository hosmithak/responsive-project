import React from 'react';
import './ViewSelectionModal.css';

const ViewSelectionModal = ({ isOpen, onClose, onSelect, projectName }) => {
    if (!isOpen) return null;

    const options = [
        {
            id: 'dashboard',
            title: 'Dashboard',
            description: 'Project metrics & insights',
            icon: (
                <div className="vsm-icon-wrapper dashboard">
                    <svg width="60" height="60" viewBox="0 0 64 64" fill="none">
                        <rect x="4" y="8" width="56" height="48" rx="4" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5"/>
                        <rect x="10" y="16" width="16" height="16" rx="2" fill="#76bc21" opacity="0.8"/>
                        <rect x="30" y="18" width="24" height="4" rx="1" fill="#cbd5e1"/>
                        <rect x="30" y="26" width="18" height="4" rx="1" fill="#cbd5e1"/>
                        <circle cx="20" cy="42" r="8" fill="#3b82f6" opacity="0.2"/>
                        <path d="M14 44L20 38L26 42" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                </div>
            )
        },
        {
            id: 'sections',
            title: 'Sections',
            description: 'Manage document structure',
            icon: (
                <div className="vsm-icon-wrapper sections">
                    <svg width="60" height="60" viewBox="0 0 64 64" fill="none">
                        <rect x="4" y="8" width="56" height="48" rx="4" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5"/>
                        <rect x="12" y="18" width="40" height="6" rx="1" fill="#76bc21" opacity="0.2"/>
                        <rect x="12" y="30" width="40" height="6" rx="1" fill="#e2e8f0"/>
                        <rect x="12" y="42" width="40" height="6" rx="1" fill="#e2e8f0"/>
                        <path d="M8 18H10" stroke="#76bc21" strokeWidth="4" strokeLinecap="round"/>
                    </svg>
                </div>
            )
        },
        {
            id: 'answering',
            title: 'Answering Page',
            description: 'Draft & review responses',
            icon: (
                <div className="vsm-icon-wrapper answering">
                    <svg width="60" height="60" viewBox="0 0 64 64" fill="none">
                        <rect x="4" y="8" width="56" height="48" rx="4" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5"/>
                        <rect x="10" y="16" width="25" height="4" rx="1" fill="#cbd5e1"/>
                        <rect x="10" y="24" width="44" height="24" rx="2" fill="white" stroke="#3b82f6" strokeWidth="1"/>
                        <path d="M42 30L45 33L50 28" stroke="#76bc21" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        <rect x="16" y="32" width="20" height="3" rx="1" fill="#3b82f6" opacity="0.2"/>
                        <rect x="16" y="39" width="30" height="3" rx="1" fill="#e2e8f0"/>
                    </svg>
                </div>
            )
        }
    ];

    return (
        <div className="vsm-overlay" onClick={onClose}>
            <div className="vsm-content" onClick={e => e.stopPropagation()}>
                <button className="vsm-close" onClick={onClose}>✕</button>
                <div className="vsm-header">
                    <h2 className="vsm-title">Please select your preferred view when opening a project</h2>
                </div>
                
                <div className="vsm-options">
                    {options.map(opt => (
                        <div key={opt.id} className={`vsm-option-card ${opt.id === 'answering' ? 'highlight' : ''}`} onClick={() => onSelect(opt.id)}>
                            <div className="vsm-option-icon">{opt.icon}</div>
                            <div className="vsm-option-label">{opt.title}</div>
                        </div>
                    ))}
                </div>

                <div className="vsm-footer">
                    <label className="vsm-remember">
                        <input type="checkbox" />
                        <span className="slider"></span>
                        <span className="remember-text">Remember my choice</span>
                    </label>
                </div>
            </div>
        </div>
    );
};

export default ViewSelectionModal;
