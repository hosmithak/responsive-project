import React from 'react';
import './ViewSelectionModal.css';

const ViewSelectionModal = ({ isOpen, onClose, onSelect, projectName }) => {
    if (!isOpen) return null;

    const options = [
        {
            id: 'dashboard',
            title: 'Dashboard',
            icon: (
                <svg width="120" height="120" viewBox="0 0 120 120" fill="none">
                    <rect x="10" y="20" width="100" height="80" rx="4" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2"/>
                    <rect x="20" y="35" width="20" height="20" rx="2" fill="#76bc21" opacity="0.8"/>
                    <rect x="50" y="35" width="50" height="8" rx="2" fill="#e2e8f0"/>
                    <rect x="50" y="47" width="30" height="8" rx="2" fill="#e2e8f0"/>
                    <circle cx="30" cy="75" r="15" fill="#3b82f6" opacity="0.2"/>
                    <path d="M22 80L30 70L38 75" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
            )
        },
        {
            id: 'sections',
            title: 'Sections',
            icon: (
                <svg width="120" height="120" viewBox="0 0 120 120" fill="none">
                    <rect x="10" y="20" width="100" height="80" rx="4" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2"/>
                    <rect x="25" y="35" width="70" height="12" rx="2" fill="#76bc21" opacity="0.2"/>
                    <rect x="25" y="55" width="70" height="12" rx="2" fill="#e2e8f0"/>
                    <rect x="25" y="75" width="70" height="12" rx="2" fill="#e2e8f0"/>
                    <path d="M15 35H20" stroke="#76bc21" strokeWidth="3" strokeLinecap="round"/>
                </svg>
            )
        },
        {
            id: 'answering',
            title: 'Answering Page',
            icon: (
                <svg width="120" height="120" viewBox="0 0 120 120" fill="none">
                    <rect x="10" y="20" width="100" height="80" rx="4" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2"/>
                    <rect x="20" y="35" width="50" height="10" rx="2" fill="#e2e8f0"/>
                    <rect x="20" y="50" width="80" height="30" rx="4" fill="white" stroke="#3b82f6" strokeWidth="1"/>
                    <rect x="30" y="60" width="40" height="5" rx="1" fill="#3b82f6" opacity="0.3"/>
                    <rect x="30" y="70" width="60" height="5" rx="1" fill="#e2e8f0"/>
                </svg>
            )
        }
    ];

    return (
        <div className="vsm-overlay" onClick={onClose}>
            <div className="vsm-content" onClick={e => e.stopPropagation()}>
                <button className="vsm-close" onClick={onClose}>✕</button>
                <h2 className="vsm-title">Please select your preferred view when opening a project</h2>
                
                <div className="vsm-options">
                    {options.map(opt => (
                        <div key={opt.id} className="vsm-option" onClick={() => onSelect(opt.id)}>
                            <div className="vsm-option-icon">{opt.icon}</div>
                            <button className="vsm-option-btn">{opt.title}</button>
                        </div>
                    ))}
                </div>

                <div className="vsm-footer">
                    <label className="vsm-remember">
                        <input type="checkbox" />
                        <span className="slider"></span>
                        Remember my choice
                    </label>
                </div>
            </div>
        </div>
    );
};

export default ViewSelectionModal;
