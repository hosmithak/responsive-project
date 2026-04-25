import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getProjectDetail, uploadProjectDocument } from '../services/projectApi';
import './ProjectImport.css';

const ProjectImport = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const fileInputRef = useRef(null);

    const [project, setProject] = useState(null);
    const [loading, setLoading] = useState(true);

    // Import progress states
    const [importStarted, setImportStarted] = useState(false);
    const [showReviewGrid, setShowReviewGrid] = useState(false);
    const [showSuccessToast, setShowSuccessToast] = useState(false);
    const [showAutoIdToast, setShowAutoIdToast] = useState(false);
    const [step1, setStep1] = useState('pending');   // File Upload
    const [step2, setStep2] = useState('pending');   // Analysis
    const [step3, setStep3] = useState('pending');   // File Mapping Agent
    const [fileInfo, setFileInfo] = useState({ fileName: '', fileType: '', sheetCount: 0 });

    // Grid states
    const [gridData, setGridData] = useState([]);
    const [catOverlay, setCatOverlay] = useState({ show: false, x: 0, y: 0, rowIndex: -1 });

    // Check if file was passed via location state
    const passedFile = location.state?.file;

    useEffect(() => {
        fetchProject();
    }, [id]);

    useEffect(() => {
        if (passedFile && project && !importStarted) {
            startImport(passedFile);
        }
    }, [passedFile, project]);

    const fetchProject = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
        } catch (err) {
            console.error('Failed to fetch project:', err);
        } finally {
            setLoading(false);
        }
    };

    const startImport = async (file) => {
        setImportStarted(true);
        setFileInfo({ fileName: file.name, fileType: '', sheetCount: 0 });

        setStep1('loading');
        await delay(1200);
        setStep1('complete');

        setStep2('loading');
        try {
            // In a real app, this would return the parsed spreadsheet rows
            await uploadProjectDocument(id, file);
            
            // Mock data for the grid based on Image 1
            setGridData([
                { sr: '1', area: 'Selection of Cloud Service Providers', spec: 'The RE shall ensure to choose Meity empaneled CSPs\' data centers holding a valid STQC audit status.', tag: 'S' },
                { sr: '', area: '', spec: 'For selection of CSPs offering PaaS and SaaS services in India the RE shall choose only Meity empaneled CSPs\' data centers holding a valid STQC audit status.', tag: 'Q' },
                { sr: '2', area: 'Data Ownership and Data Localization', spec: 'While choosing the CSP the RE should consider the below mentioned points', tag: 'S' },
                { sr: '', area: '', spec: 'Data Ownership always lies with RE Irrespective of the CSP', tag: 'Q' },
                { sr: '', area: '', spec: 'Data visibility should provide at any given point of time by respective CSP', tag: 'Q' },
                { sr: '', area: '', spec: 'Data localization within the legal boundaries of India', tag: 'Q' },
                { sr: '3', area: 'Responsibility of the Regulated Entity', spec: 'There should be a defined SOD with respect to all activities of the cloud services between the RE and CSP.', tag: 'S' },
                { sr: '', area: '', spec: 'In the event of a managed service provider or System Integrator being involved in procurement of cloud services there should be clear defined SOD with respect to MSP/SI and the same shall be included in the agreement', tag: 'Q' },
                { sr: '4', area: 'Due Diligence by the Regulated Entity', spec: 'A proper due diligence process should be established to assess the capabilities and suitability of a cloud service provider before the engagement.', tag: 'S' },
                { sr: '5', area: 'Security Controls', spec: 'Necessarry security control assesment by RE for the respective CSP should consider the below mentioned key points', tag: 'S' },
                { sr: '', area: '', spec: 'Vulnerability Management and Patch Management', tag: 'Q' },
                { sr: '', area: '', spec: 'Monitoring', tag: 'Q' },
                { sr: '', area: '', spec: 'Incident Management', tag: 'Q' },
                { sr: '', area: '', spec: 'Secure Key Management', tag: 'Q' },
            ]);

            setFileInfo({ fileName: file.name, fileType: 'XLSX', sheetCount: 1 });
            await delay(600);
            setStep2('complete');

            setStep3('loading');
            await delay(1500);
            setStep3('complete');
            setShowAutoIdToast(true);
            setTimeout(() => setShowAutoIdToast(false), 5000);
        } catch (err) {
            console.error('Import failed:', err);
            setStep2('complete');
            setStep3('complete');
        }
    };

    const handleFileSelect = () => fileInputRef.current?.click();

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) startImport(file);
    };

    const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    const handleCellClick = (e, index) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setCatOverlay({
            show: true,
            x: rect.left,
            y: rect.bottom + window.scrollY,
            rowIndex: index
        });
    };

    const handleApplyTag = (tag) => {
        const newData = [...gridData];
        newData[catOverlay.rowIndex].tag = tag;
        setGridData(newData);
        setCatOverlay({ show: false, x: 0, y: 0, rowIndex: -1 });
    };

    const handleFinalImport = () => {
        setShowSuccessToast(true);
        setTimeout(() => {
            navigate(`/projects/${id}/sections`, { state: { imported: true } });
        }, 2000);
    };

    if (loading) return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;

    const allComplete = step1 === 'complete' && step2 === 'complete' && step3 === 'complete';

    return (
        <div className="import-page">
            <div className="import-sidebar">
                <div className="import-sidebar-logo">
                    <svg viewBox="0 0 32 32" fill="none" width="24" height="24">
                        <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                        <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                    </svg>
                </div>
                {['📄', '📁', '📤', '📊', '👥', '📋', '🔄', '⚙️'].map((icon, i) => (
                    <div key={i} className={`import-sidebar-icon ${i === 1 ? 'active' : ''}`}>{icon}</div>
                ))}
            </div>

            <div style={{ marginLeft: 48, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <header className="import-header">
                    <div className="import-header-top">
                        <div className="import-header-left">
                            <div className="import-logo">
                                <svg viewBox="0 0 32 32" fill="none" width="28" height="28">
                                    <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                                    <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                                </svg>
                            </div>
                            <div className="import-breadcrumb">
                                <div className="import-bc-path">
                                    <span onClick={() => navigate('/projects')}>Projects</span>
                                    <span className="import-bc-separator">/</span>
                                    <span onClick={() => navigate(`/projects/${id}/sections`)}>Sections</span>
                                    <span className="import-bc-separator">/</span>
                                    <span>{project?.name || 'Project'}</span>
                                </div>
                                <h1 className="import-doc-title">
                                    {fileInfo.fileName || 'Upload Document'}
                                </h1>
                            </div>
                        </div>
                        <div className="import-header-right">
                            {fileInfo.fileName && (
                                <div className="import-status-row">
                                    <span className="import-doc-name-bar">{fileInfo.fileName}</span>
                                    <span className="import-draft-badge">Draft</span>
                                    <button className="import-dots-menu">⋮</button>
                                </div>
                            )}
                            <span className="import-badge-ask">✦ Ask</span>
                            <div className="import-header-avatar">AS</div>
                        </div>
                    </div>
                </header>

                <div className="import-content" style={showReviewGrid ? { maxWidth: '100%', padding: '20px' } : {}}>
                    {!importStarted ? (
                        <div className="import-card" style={{ textAlign: 'center', padding: '60px' }}>
                            <h3>Upload a Document</h3>
                            <button className="import-btn-review" onClick={handleFileSelect} style={{ maxWidth: 200, marginTop: 20 }}>
                                Choose File
                            </button>
                            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.pdf,.docx" style={{ display: 'none' }} onChange={handleFileChange} />
                        </div>
                    ) : !showReviewGrid ? (
                        <div className="import-card">
                            <div className="import-card-header">
                                <h2 className="import-card-title">Importing</h2>
                            </div>
                            <div className="import-steps">
                                <Step label="File Upload Complete" status={step1} />
                                <Step label="Analysis Complete" status={step2} sub={fileInfo.fileType} />
                                <Step label="File Mapping Agent" status={step3} />
                            </div>
                            {allComplete && (
                                <button className="import-btn-review" onClick={() => setShowReviewGrid(true)}>
                                    Review and Import
                                </button>
                            )}
                        </div>
                    ) : (
                        /* Image 1: Review Grid View */
                        <div className="import-review-container">
                            <div className="review-toolbar">
                                <div className="review-toolbar-left">
                                    <button className="btn-icon-tool">☰</button>
                                    <button className="btn-icon-tool">↩</button>
                                    <button className="btn-icon-tool">↪</button>
                                    <button className="btn-icon-tool">🎛️</button>
                                    <button className="btn-icon-tool">⚡</button>
                                </div>
                                <div className="review-toolbar-right">
                                    <button className="import-btn-review" style={{ width: 'auto', padding: '8px 24px' }} onClick={handleFinalImport}>
                                        Import
                                    </button>
                                </div>
                            </div>

                            <div className="review-grid-wrapper">
                                <table className="review-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: 40 }}></th>
                                            <th style={{ width: 60 }}>Sr No.</th>
                                            <th style={{ width: 250 }}>Area</th>
                                            <th>Specification can be considered</th>
                                            <th style={{ width: 100 }}>Response</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {gridData.map((row, i) => (
                                            <tr key={i} className="review-row">
                                                <td style={{ textAlign: 'center' }}>
                                                    {row.tag && <span className={`tag-badge ${row.tag}`}>{row.tag}</span>}
                                                </td>
                                                <td>{row.sr}</td>
                                                <td onClick={(e) => handleCellClick(e, i)}>{row.area}</td>
                                                <td onClick={(e) => handleCellClick(e, i)}>
                                                    {row.tag === 'Q' && <span className="tag-badge Q" style={{ marginRight: 8 }}>Q</span>}
                                                    {row.spec}
                                                </td>
                                                <td></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>

                                {/* Image 2: Categorization Overlay */}
                                {catOverlay.show && (
                                    <div className="cat-overlay" style={{ left: catOverlay.x, top: catOverlay.y }}>
                                        <CatOption icon="H" label="Header" onClick={() => handleApplyTag('H')} />
                                        <CatOption icon="S" label="Section" onClick={() => handleApplyTag('S')} />
                                        <CatOption icon="Q" label="Question" onClick={() => handleApplyTag('Q')} />
                                        <CatOption icon="A" label="Answer" onClick={() => handleApplyTag('A')} />
                                        <CatOption icon="D" label="Description" onClick={() => handleApplyTag('D')} />
                                        <div style={{ width: '100%', height: 1, background: '#334155', margin: '4px 0' }}></div>
                                        <div className="cat-option" onClick={() => setCatOverlay({ ...catOverlay, show: false })}>
                                            <span className="cat-option-label" style={{ color: '#ef4444' }}>Ignore Row</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Right avatar panel */}
            <div className="import-avatars">
                <Avatar name="Harsh Diwase" color="purple" initials="HD" />
                <Avatar name="Ashish Kumar Singh" color="green" initials="AS" />
            </div>

            {showSuccessToast && (
                <div className="import-success-toast">
                    <span>✓ Imported Successfully</span>
                </div>
            )}

            {showAutoIdToast && (
                <div className="auto-id-toast">
                    <div className="auto-id-toast-content">
                        <div className="auto-id-toast-icon-circle">✓</div>
                        <div className="auto-id-toast-text">
                            <div className="auto-id-toast-title">Auto-identification complete</div>
                            <div className="auto-id-toast-desc">1/1 sheet(s) have been Auto-Identified.</div>
                            <div className="auto-id-toast-sub">Please review the markings and make necessary changes if required.</div>
                        </div>
                    </div>
                    <button className="auto-id-toast-close" onClick={() => setShowAutoIdToast(false)}>✕</button>
                </div>
            )}
        </div>
    );
};

const Step = ({ label, status, sub }) => (
    <div className="import-step">
        <div className={`import-step-icon ${status}`}>
            {status === 'complete' ? '✓' : status === 'loading' ? <div className="import-spinner"></div> : '○'}
        </div>
        <div className="import-step-body">
            <div className="import-step-title">{label}</div>
            <div className="import-step-desc">{sub && <span className="import-step-tag">{sub}</span>} Processed</div>
        </div>
    </div>
);

const CatOption = ({ icon, label, onClick }) => (
    <div className="cat-option" onClick={onClick}>
        <div className={`cat-option-icon ${icon}`}>{icon}</div>
        <span className="cat-option-label">{label}</span>
    </div>
);

const Avatar = ({ name, color, initials }) => (
    <div className="import-avatar-item">
        <div className={`import-avatar-circle ${color}`}>{initials}</div>
        <span className="import-avatar-name">{name}</span>
    </div>
);

export default ProjectImport;
