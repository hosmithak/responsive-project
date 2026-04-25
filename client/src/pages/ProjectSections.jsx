import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail } from '../services/projectApi';
import './ProjectSections.css';

const ProjectSections = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const fileInputRef = useRef(null);

    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAiMenu, setShowAiMenu] = useState(false);
    
    // UI States
    const [aiModalStep, setAiModalStep] = useState(0); 
    const [selectedSections, setSelectedSections] = useState([]);
    const [showSuccess, setShowSuccess] = useState(false);

    const queryParams = new URLSearchParams(location.search);
    const isJustCreated = queryParams.get('created') === 'true';

    useEffect(() => {
        if (isJustCreated) {
            setShowSuccess(true);
            setTimeout(() => setShowSuccess(false), 5000);
        }
    }, [isJustCreated]);

    useEffect(() => {
        fetchData();
    }, [id]);

    const fetchData = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            setQuestions(data.questions || []);
            
            if (data.questions && data.questions.length > 0) {
                // Pre-select all indices
                const indices = [];
                const seen = new Set();
                data.questions.forEach((q, i) => {
                    if (!seen.has(q.section)) {
                        indices.push(i);
                        seen.add(q.section);
                    }
                });
                setSelectedSections(indices);
            }
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleGenerate = () => {
        setAiModalStep(0);
        navigate(`/projects/${id}/ai-review`);
    };

    const handleUploadClick = () => {
        navigate(`/projects/${id}/import`);
    };

    const sectionGroups = questions.reduce((acc, q) => {
        const secName = q.section || 'General';
        if (!acc[secName]) acc[secName] = { name: secName, total: 0, answered: 0 };
        acc[secName].total += 1;
        if (q.status === 'COMPLETED') acc[secName].answered += 1;
        return acc;
    }, {});

    const sections = Object.values(sectionGroups).map((sec, idx) => ({
        id: idx,
        name: sec.name,
        answered: `${sec.answered}/${sec.total}`,
        progress: Math.round((sec.answered / sec.total) * 100),
        status: sec.answered === sec.total ? 'completed' : 'pending'
    }));

    if (loading) return <div className="sections-loading">Loading Sections...</div>;

    const hasNoSections = sections.length === 0;

    return (
        <ProjectLayout project={project}>
            <div className="sections-view-container">
                {/* Success Notification */}
                {showSuccess && (
                    <div className="sections-success-toast">
                        <div className="toast-content">
                            <span className="check-circle">✓</span>
                            <span className="msg">Imported Successfully</span>
                        </div>
                        <button className="toast-close" onClick={() => setShowSuccess(false)}>✕</button>
                    </div>
                )}

                <div className="sections-toolbar">
                    <div className="toolbar-left">
                        <h2 className="sections-title">Sections ({sections.length})</h2>
                    </div>
                    <div className="toolbar-right">
                        <button className="btn-secondary-tool">📤 Export</button>
                        <button className="btn-secondary-tool">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 6 }}>
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                            </svg>
                            Authors
                        </button>
                        <button className="btn-secondary-tool">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: 6 }}>
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                            </svg>
                            All Sections
                        </button>
                        <div className="ai-dropdown-container">
                            <button className="btn-responsive-ai" onClick={() => setShowAiMenu(!showAiMenu)}>
                                ✨ Responsive AI ▾
                            </button>
                            {showAiMenu && (
                                <div className="ai-menu-popover">
                                    <div className="ai-pop-item" onClick={() => { setAiModalStep(1); setShowAiMenu(false); }}>
                                        <div className="ai-pop-icon purple">+</div>
                                        <div className="text">
                                            <p className="label">AI Draft</p>
                                            <p className="desc">Generate content using Responsive's AI</p>
                                        </div>
                                    </div>
                                    <div className="ai-pop-item" onClick={() => setShowAiMenu(false)}>
                                        <div className="ai-pop-icon blue">+</div>
                                        <div className="text">
                                            <p className="label">Quality Check</p>
                                            <p className="desc">Check responses for quality issues</p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="btn-new-section">New Section ▾</button>
                        <button className="btn-plus-action">＋</button>
                    </div>
                </div>

                <div className="sections-content-area">
                    {hasNoSections ? (
                        <div className="sections-empty-state">
                            <div className="empty-content">
                                <p className="welcome">Welcome {user?.email?.split('@')[0] || 'User'},</p>
                                <h3 className="get-started">Get started by adding sections to the project.</h3>
                                <div className="empty-cards">
                                    <div className="empty-card" onClick={handleUploadClick}>
                                        <div className="icon-circle upload">☁</div>
                                        <p>Upload document to import sections and questions</p>
                                        <button className="btn-empty">Upload Document</button>
                                    </div>
                                    <div className="empty-card">
                                        <div className="icon-circle manual">📋</div>
                                        <p>Add new sections manually to organize your questionnaire.</p>
                                        <button className="btn-empty secondary">Add Sections ▾</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="sections-table-wrapper">
                            <table className="sections-data-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: 40 }}><input type="checkbox" checked readOnly /></th>
                                        <th># Section Name</th>
                                        <th>Authors</th>
                                        <th>Reviewers</th>
                                        <th>Guests</th>
                                        <th style={{ width: 140 }}>Answered</th>
                                        <th style={{ width: 140 }}>Questions Reviewed</th>
                                        <th style={{ width: 40 }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sections.map((sec, idx) => (
                                        <tr key={idx}>
                                            <td><input type="checkbox" checked readOnly /></td>
                                            <td className="sec-name-col">
                                                <div className="name-with-icon">
                                                    <span className="excel-icon">
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="#1d6f42"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M15 9h-6v6h6V9z" fill="#fff" /></svg>
                                                    </span>
                                                    <span className="name">{idx + 1}. {sec.name}</span>
                                                </div>
                                            </td>
                                            <td><div className="role-add-btn">＋</div></td>
                                            <td><div className="role-add-btn">＋</div></td>
                                            <td><div className="role-add-btn">＋</div></td>
                                            <td>
                                                <div className="table-progress-cell">
                                                    <span className="count">{sec.answered}</span>
                                                    <div className="progress-bar-bg">
                                                        <div className="progress-bar-fill" style={{ width: `${sec.progress}%` }}></div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <div className="table-progress-cell">
                                                    <span className="count">0/0</span>
                                                    <div className="progress-bar-bg">
                                                        <div className="progress-bar-fill grey"></div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="more-actions">⋮</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* AI Draft Modal Step 1: Select Sections */}
                {aiModalStep === 1 && (
                    <div className="ai-modal-overlay">
                        <div className="ai-modal-card">
                            <div className="ai-modal-header">
                                <h3>AI Draft : Select Sections</h3>
                                <button className="close-btn" onClick={() => setAiModalStep(0)}>✕</button>
                            </div>
                            <div className="ai-modal-body">
                                <p className="selection-info">Choose the sections that you want AI to answer. <span className="selected-count">Selected ({selectedSections.length}/{sections.length})</span></p>
                                <div className="ai-sec-list">
                                    <table className="ai-sec-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 40 }}><input type="checkbox" checked /></th>
                                                <th>Section</th>
                                                <th>Filters</th>
                                                <th>Answered</th>
                                                <th>Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sections.map((sec, idx) => (
                                                <tr key={idx} className={selectedSections.includes(idx) ? 'selected' : ''}>
                                                    <td><input type="checkbox" checked={selectedSections.includes(idx)} readOnly /></td>
                                                    <td>{idx + 1}. {sec.name}</td>
                                                    <td>-</td>
                                                    <td>{sec.answered}</td>
                                                    <td><span className="cal-icon">📅</span></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="modal-links">
                                    <span className="link-text">Switch to legacy Auto Respond ⓘ</span>
                                </div>
                            </div>
                            <div className="ai-modal-footer">
                                <button className="btn-cancel" onClick={() => setAiModalStep(0)}>Cancel</button>
                                <button className="btn-next" onClick={() => setAiModalStep(2)}>Next</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* AI Draft Modal Step 2: Instructions & Filters */}
                {aiModalStep === 2 && (
                    <div className="ai-modal-overlay">
                        <div className="ai-modal-card">
                            <div className="ai-modal-header">
                                <div className="header-left-back">
                                    <button className="back-arrow" onClick={() => setAiModalStep(1)}>←</button>
                                    <h3>AI Draft : Instructions & Filters (Optional)</h3>
                                </div>
                                <button className="close-btn" onClick={() => setAiModalStep(0)}>✕</button>
                            </div>
                            <div className="ai-modal-body no-pad">
                                <div className="info-banner">
                                    The filters you choose here will be applied to all the selected sections.
                                </div>
                                <div className="modal-scroll-body">
                                    <div className="form-group-ai">
                                        <label>AI Instructions ⓘ</label>
                                        <textarea 
                                            placeholder='Provide instructions such as, "Answer with a focus on our domain, and team excellence in delivering cutting-edge applications tailored to meet diverse client needs."' 
                                            rows={4}
                                        />
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Filters</label>
                                        <div className="filter-hint">
                                            1. Searchable custom fields applicable to both Document Library and Answer Library will be listed.<br/>
                                            2. The Response Header field shows headers from question in the collections you select.
                                        </div>
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Content Type</label>
                                        <div className="ai-multi-select">
                                            <span className="tag">Q&A Pairs</span>
                                            <span className="tag">Documents</span>
                                            <span className="chevron-down">▾</span>
                                        </div>
                                    </div>

                                    <div className="form-group-ai split">
                                        <div className="field-half">
                                            <label>Tags</label>
                                            <div className="inline-select-wrap">
                                                <select><option>Any</option></select>
                                                <div className="select-placeholder">Select</div>
                                            </div>
                                        </div>
                                        <div className="field-half">
                                            <div className="inline-select-wrap no-label">
                                                <div className="select-placeholder">Exclude Tags</div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Collections</label>
                                        <div className="inline-select-wrap">
                                            <select><option>Any</option></select>
                                            <div className="select-placeholder">Select</div>
                                        </div>
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Response Headers</label>
                                        <div className="select-placeholder border">Response Headers</div>
                                    </div>

                                    <div className="form-group-ai">
                                        <label>Language</label>
                                        <div className="select-placeholder border green-border">Select <span className="chevron">▾</span></div>
                                    </div>
                                </div>
                            </div>
                            <div className="ai-modal-footer">
                                <button className="btn-cancel" onClick={() => setAiModalStep(0)}>Cancel</button>
                                <button className="btn-generate" onClick={handleGenerate}>Generate Answers</button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </ProjectLayout>
    );
};

export default ProjectSections;
