import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
    searchLibrary, createQAPair, updateQAPair, deleteQAPair,
    uploadDocument, deleteDocument, trackUsage, updateRating, getDocumentChunks
} from '../services/libraryApi';
import './ContentLibrary.css';

const FILE_ICONS = {
    pdf: '📕', docx: '📘', txt: '📄', csv: '📊', xlsx: '📗', default: '📁'
};

const ContentLibrary = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const fileInputRef = useRef(null);

    const [activeTab, setActiveTab] = useState('Q&A Pairs');
    const [qas, setQas] = useState([]);
    const [docs, setDocs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');

    // Modals
    const [showNewDropdown, setShowNewDropdown] = useState(false);
    const [showQAModal, setShowQAModal] = useState(false);
    const [showDocModal, setShowDocModal] = useState(false);
    const [editingQA, setEditingQA] = useState(null);
    const [newQA, setNewQA] = useState({ question: '', answer: '', category: 'General', tags: '' });

    // Doc upload state
    const [docFile, setDocFile] = useState(null);
    const [docCategory, setDocCategory] = useState('General');
    const [docTags, setDocTags] = useState('');
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    const [uploadSummary, setUploadSummary] = useState(null);

    // Chunks Modal
    const [showChunksModal, setShowChunksModal] = useState(false);
    const [showBulkModal, setShowBulkModal] = useState(false);
    const [selectedDocChunks, setSelectedDocChunks] = useState([]);
    const [selectedDocName, setSelectedDocName] = useState('');
    const [bulkFile, setBulkFile] = useState(null);

    // Filtering
    const [selectedCategories, setSelectedCategories] = useState([]);
    const [selectedTags, setSelectedTags] = useState([]);

    useEffect(() => { fetchContent(); }, []);

    const fetchContent = async (params = {}) => {
        setLoading(true);
        try {
            const data = await searchLibrary(params);
            setQas(data.qas || []);
            setDocs(data.docs || []);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleSearch = (e) => {
        e.preventDefault();
        fetchContent({ q: searchQuery, category: selectedCategories.join(','), tags: selectedTags.join(',') });
    };

    const toggleCategory = (cat) => {
        const newCats = selectedCategories.includes(cat) 
            ? selectedCategories.filter(c => c !== cat) 
            : [...selectedCategories, cat];
        setSelectedCategories(newCats);
        fetchContent({ q: searchQuery, category: newCats.join(','), tags: selectedTags.join(',') });
    };

    const toggleTag = (tag) => {
        const newTags = selectedTags.includes(tag) 
            ? selectedTags.filter(t => t !== tag) 
            : [...selectedTags, tag];
        setSelectedTags(newTags);
        fetchContent({ q: searchQuery, category: selectedCategories.join(','), tags: newTags.join(',') });
    };

    const handleCreateQA = async (e) => {
        e.preventDefault();
        try {
            const payload = { ...newQA, tags: newQA.tags.split(',').map(t => t.trim()).filter(Boolean) };
            if (editingQA) {
                await updateQAPair(editingQA._id, payload);
            } else {
                await createQAPair(payload);
            }
            setShowQAModal(false);
            setEditingQA(null);
            setNewQA({ question: '', answer: '', category: 'General', tags: '' });
            fetchContent();
        } catch (err) {
            alert('Failed to save Q&A');
        }
    };

    const handleBulkUpload = async (e) => {
        e.preventDefault();
        if (!bulkFile) return alert('Please select a file');
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('file', bulkFile);
            
            const token = localStorage.getItem('token');
            const res = await fetch('http://localhost:5000/api/library/qa/bulk', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await res.json();
            if (res.ok) {
                alert(data.message);
                setShowBulkModal(false);
                setBulkFile(null);
                fetchContent();
            } else {
                alert(data.message || 'Import failed');
            }
        } catch (err) {
            alert('Import failed');
        } finally {
            setUploading(false);
        }
    };

    const handleUploadDoc = async (e) => {
        e.preventDefault();
        if (!docFile) return alert('Please select a file');
        setUploading(true);
        setUploadProgress('📤 Uploading file...');
        
        try {
            setTimeout(() => setUploadProgress('🔍 Extracting content & tables...'), 1000);
            setTimeout(() => setUploadProgress('✂️ Splitting into chunks...'), 3000);
            setTimeout(() => setUploadProgress('🧠 Generating vector embeddings...'), 5000);
            setTimeout(() => setUploadProgress('💾 Storing in MongoDB...'), 7000);

            const result = await uploadDocument(docFile, docCategory, docTags);
            setUploadSummary(result);
            setUploadProgress('✅ Processing complete!');
            
            setTimeout(() => {
                setShowDocModal(false);
                setUploadSummary(null);
                setUploadProgress('');
                setDocFile(null);
                setDocCategory('General');
                setDocTags('');
                fetchContent();
            }, 3000);
        } catch (err) {
            alert('Upload failed: ' + (err.response?.data?.message || err.message));
            setUploadProgress('');
        } finally {
            setUploading(false);
        }
    };

    const handleViewChunks = async (doc) => {
        try {
            setSelectedDocName(doc.filename);
            const chunks = await getDocumentChunks(doc._id);
            setSelectedDocChunks(chunks);
            setShowChunksModal(true);
        } catch (err) {
            alert('Failed to load chunks');
        }
    };

    const handleDeleteQA = async (id) => {
        if (!window.confirm('Delete this Q&A pair?')) return;
        try { await deleteQAPair(id); fetchContent(); }
        catch { alert('Delete failed'); }
    };

    const handleDeleteDoc = async (id) => {
        if (!window.confirm('Delete this document and all its chunks?')) return;
        try { await deleteDocument(id); fetchContent(); }
        catch { alert('Delete failed'); }
    };

    const handleDownloadDoc = (id) => {
        downloadDocument(id);
    };

    const handleCopy = (text) => {
        navigator.clipboard.writeText(text);
        // Brief visual feedback
        const el = document.getElementById('copy-toast');
        if (el) { el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 1500); }
    };

    const handleLogout = () => { logout(); navigate('/login'); };

    const openEditQA = (qa) => {
        setEditingQA(qa);
        setNewQA({ question: qa.question, answer: qa.answer, category: qa.category || 'General', tags: (qa.tags || []).join(', ') });
        setShowQAModal(true);
    };

    const openNewQA = () => { setShowNewDropdown(false); setEditingQA(null); setNewQA({ question: '', answer: '', category: 'General', tags: '' }); setShowQAModal(true); };
    const openNewDoc = () => { setShowNewDropdown(false); setShowDocModal(true); };

    const filteredTags = [...new Set([
        ...qas.flatMap(q => q.tags || []),
        ...docs.flatMap(d => d.tags || [])
    ])];

    return (
        <div className="cl-wrapper">
            {/* 1. Slim Navigation Sidebar (Far Left) */}
            <aside className="cl-slim-nav">
                <div className="slim-top">
                    <div className="cl-launcher-dots">⠿</div>
                </div>
                <div className="slim-items">
                    <div className="slim-item" onClick={() => navigate('/dashboard')} title="Dashboard">🏠</div>
                    <div className="slim-item" onClick={() => navigate('/my-work')} title="My Work">📋</div>
                    <div className="slim-item" onClick={() => navigate('/projects')} title="Projects">📂</div>
                    <div className="slim-item active" title="Content Library">📙</div>
                    <div className="slim-item" onClick={() => navigate('/rfp')} title="RFP Automation">⚡</div>
                    <div className="slim-item" onClick={() => navigate('/reports')} title="Reports">📊</div>
                </div>
                <div className="slim-bottom">
                    <div className="slim-user-initials">AS</div>
                </div>
            </aside>

            {/* 2. Content Filters Sidebar */}
            <aside className="cl-filters-sidebar">
                <div className="cl-sidebar-brand">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                        <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#76bc21" />
                    </svg>
                    <span className="brand-name">Library</span>
                </div>
                
                <div className="cl-filter-scroller">
                    <div className="cl-filter-group-main">
                        <div className="cl-filter-main-header">
                            <span>Filters</span>
                            <span className="cl-view-all">View All</span>
                        </div>
                        <div className="cl-filter-search-container">
                            <input type="text" placeholder="Search Across Filters" className="cl-filter-input" />
                        </div>
                    </div>

                    <div className="cl-filter-section expanded">
                        <div className="cl-filter-section-title">Project Name <span className="chevron">▼</span></div>
                        <div className="cl-filter-search-container">
                            <input type="text" placeholder="Search Project Name" className="cl-filter-input-small" />
                        </div>
                        <div className="cl-filter-list">
                            <label><input type="checkbox" /> Agrotech (312)</label>
                            <label><input type="checkbox" /> Not Assigned (299)</label>
                            <label><input type="checkbox" /> Yes Bank (292)</label>
                            <label><input type="checkbox" /> Goldman Financial (264)</label>
                        </div>
                        <div className="cl-view-more">View All Project Name</div>
                    </div>

                    <div className="cl-filter-section">
                        <div className="cl-filter-section-title">Section Name <span className="chevron">▶</span></div>
                    </div>
                    <div className="cl-filter-section">
                        <div className="cl-filter-section-title">Tags <span className="chevron">▶</span></div>
                    </div>
                </div>
            </aside>

            {/* 3. Main Content Area */}
            <main className="cl-main-area">
                <header className="cl-top-header">
                    <div className="cl-header-left-group">
                        <div className="cl-breadcrumb">
                            <span>CONTENT LIBRARY / <strong>LIBRARY</strong></span>
                        </div>
                    </div>
                    <div className="cl-header-center-group">
                        <div className="cl-omni-search">
                            <span className="search-icon">🔍</span>
                            <input 
                                type="text" 
                                placeholder="Search using question, context or keyword(s)..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && handleSearch(e)}
                            />
                            <span className="cl-search-badge">Hybrid</span>
                        </div>
                    </div>
                    <div className="cl-header-right-group">
                        <div className="cl-new-wrapper">
                            <button className="cl-btn-green-new" onClick={() => setShowNewDropdown(!showNewDropdown)}>+ New ▼</button>
                            {showNewDropdown && (
                                <div className="cl-new-dropdown-menu">
                                    <div className="cl-dropdown-item" onClick={() => { setShowQAModal(true); setShowNewDropdown(false); }}>
                                        <span className="icon">➕</span>
                                        <div className="text">
                                            <strong>Q&A Pair</strong>
                                            <span>Add a single question and answer</span>
                                        </div>
                                    </div>
                                    <div className="cl-dropdown-item" onClick={() => { setShowBulkModal(true); setShowNewDropdown(false); }}>
                                        <span className="icon">📄</span>
                                        <div className="text">
                                            <strong>Q&As from File</strong>
                                            <span>Import from CSV or Excel</span>
                                        </div>
                                    </div>
                                    <div className="cl-dropdown-item" onClick={() => { setShowDocModal(true); setShowNewDropdown(false); }}>
                                        <span className="icon">📁</span>
                                        <div className="text">
                                            <strong>Document</strong>
                                            <span>Upload PDF/Doc for RAG</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="cl-btn-blue-ask">✨ Ask</button>
                        <div className="cl-header-tool-icons">
                            <span className="tool-icon">❓</span>
                            <span className="tool-icon">🔔</span>
                        </div>
                    </div>
                </header>

                <div className="cl-body-content">
                    <div className="cl-nav-tabs">
                        <button 
                            className={`cl-nav-tab ${activeTab === 'qa' ? 'active' : ''}`}
                            onClick={() => setActiveTab('qa')}
                        >
                            Q&A Pairs <span className="badge">{qas.length}</span>
                        </button>
                        <button 
                            className={`cl-nav-tab ${activeTab === 'docs' ? 'active' : ''}`}
                            onClick={() => setActiveTab('docs')}
                        >
                            Documents <span className="badge">{docs.length}</span>
                        </button>
                        <button className="cl-nav-tab">Sections <span className="badge">0</span></button>
                    </div>

                    <div className="cl-toolbar">
                        <div className="cl-toolbar-left">
                            <input type="checkbox" />
                            <span>Select (0/{qas.length})</span>
                        </div>
                        <div className="cl-toolbar-right">
                            <div className="cl-sort-dropdown">
                                <span>Sort By</span>
                                <span className="sort-value">Relevance ▼</span>
                            </div>
                            <div className="cl-view-switchers">
                                <span className="view-icon active">▤</span>
                                <span className="view-icon">▦</span>
                            </div>
                        </div>
                    </div>

                    <div className="cl-qa-results">
                        {loading ? (
                            <div className="cl-loading-state">Loading library content...</div>
                        ) : activeTab === 'qa' ? (
                            qas.length === 0 ? (
                                <div className="cl-empty-state">No Q&A pairs found matching your criteria.</div>
                            ) : (
                                qas.map(qa => (
                                    <div key={qa._id} className="cl-qa-card-premium">
                                        <div className="cl-card-header-bar">
                                            <div className="cl-card-header-left">
                                                <input type="checkbox" />
                                                <span className="cl-lock-icon">🔒</span>
                                                <span className="cl-timestamp">Last Updated {new Date(qa.updatedAt).toLocaleDateString()} by <span className="cl-author-badge">Admin</span></span>
                                            </div>
                                            <div className="cl-card-header-right">
                                                <span className="card-action" onClick={() => handleCopy(qa.answer)} title="Copy Answer">📋</span>
                                                <span className="card-action" onClick={() => openEditQA(qa)} title="Edit">✏️</span>
                                                <span className="card-action" onClick={() => handleDeleteQA(qa._id)} title="Delete">🗑️</span>
                                            </div>
                                        </div>
                                        <div className="cl-card-content">
                                            <h3 className="cl-card-question">{qa.question}</h3>
                                            <div className="cl-card-metas">
                                                <div className="cl-card-stars">★★★★★</div>
                                                <span className="cl-card-usage">📊 Used {qa.usageCount || 0} times</span>
                                                <div className="cl-card-badges">
                                                    <span className="cl-card-badge blue">{qa.category || 'General'}</span>
                                                    {qa.tags?.map(t => <span key={t} className="cl-card-badge">{t}</span>)}
                                                </div>
                                            </div>
                                            <div className="cl-card-response-box">
                                                <div className="cl-response-box-header">
                                                    <span className="label">Response Content</span>
                                                    <div className="actions">
                                                        <span className="action-link" onClick={() => handleCopy(qa.answer)}>Copy</span>
                                                        <span className="action-link" onClick={() => openEditQA(qa)}>Edit</span>
                                                    </div>
                                                </div>
                                                <div className="cl-response-box-body">
                                                    {qa.answer}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )
                        ) : (
                            /* Documents View */
                            <div className="cl-docs-grid">
                                {docs.length === 0 ? (
                                    <div className="cl-empty-state">No documents found.</div>
                                ) : (
                                    docs.map(doc => (
                                        <div key={doc._id} className="cl-doc-card">
                                            <div className="cl-doc-icon">{FILE_ICONS[doc.filename.split('.').pop()] || '📄'}</div>
                                            <div className="cl-doc-info">
                                                <h4 className="cl-doc-name">{doc.filename}</h4>
                                                <div className="cl-doc-meta">
                                                    <span>{doc.category}</span> • <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                                                </div>
                                            </div>
                                            <div className="cl-doc-actions">
                                                <button className="cl-btn-small" onClick={() => handleViewChunks(doc)}>View Chunks</button>
                                                <button className="cl-btn-small delete">🗑️</button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </main>


            {/* Copy Toast */}
            <div id="copy-toast" className="cl-toast">Copied to clipboard!</div>

            {/* Q&A Modal */}
            {showQAModal && (
                <div className="cl-modal-overlay" onClick={() => setShowQAModal(false)}>
                    <div className="cl-modal" onClick={e => e.stopPropagation()}>
                        <div className="cl-modal-header">
                            <h2>{editingQA ? 'Edit' : 'New'} Q&A Pair</h2>
                            <button className="cl-modal-close" onClick={() => setShowQAModal(false)}>✕</button>
                        </div>
                        <form onSubmit={handleCreateQA}>
                            <div className="cl-form-group">
                                <label>Question <span className="required">*</span></label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Enter the question..."
                                    value={newQA.question}
                                    onChange={e => setNewQA({ ...newQA, question: e.target.value })}
                                />
                            </div>
                            <div className="cl-form-group">
                                <label>Answer <span className="required">*</span></label>
                                <textarea
                                    required
                                    rows={5}
                                    placeholder="Enter the answer..."
                                    value={newQA.answer}
                                    onChange={e => setNewQA({ ...newQA, answer: e.target.value })}
                                />
                            </div>
                            <div className="cl-form-row">
                                <div className="cl-form-group">
                                    <label>Category</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Security, HR, General"
                                        value={newQA.category}
                                        onChange={e => setNewQA({ ...newQA, category: e.target.value })}
                                    />
                                </div>
                                <div className="cl-form-group">
                                    <label>Tags (comma separated)</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. compliance, policy"
                                        value={newQA.tags}
                                        onChange={e => setNewQA({ ...newQA, tags: e.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="cl-modal-footer">
                                <button type="button" className="cl-btn-ghost" onClick={() => setShowQAModal(false)}>Cancel</button>
                                <button type="submit" className="cl-btn-primary">{editingQA ? 'Save Changes' : 'Add to Library'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Bulk Upload Modal */}
            {showBulkModal && (
                <div className="cl-modal-overlay" onClick={() => setShowBulkModal(false)}>
                    <div className="cl-modal" onClick={e => e.stopPropagation()}>
                        <div className="cl-modal-header">
                            <h2>Bulk Import Q&A</h2>
                            <button className="cl-modal-close" onClick={() => setShowBulkModal(false)}>✕</button>
                        </div>
                        <form onSubmit={handleBulkUpload}>
                            <div className="cl-form-group">
                                <label>Select CSV or Excel File</label>
                                <input 
                                    type="file" 
                                    accept=".csv, .xlsx, .xls" 
                                    onChange={e => setBulkFile(e.target.files[0])}
                                    required
                                />
                                <p className="cl-help-text">File should have 'Question' and 'Answer' columns.</p>
                            </div>
                            <div className="cl-modal-footer">
                                <button type="button" className="cl-btn-ghost" onClick={() => setShowBulkModal(false)}>Cancel</button>
                                <button type="submit" className="cl-btn-primary" disabled={uploading}>
                                    {uploading ? 'Importing...' : 'Start Import'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Document Upload Modal */}
            {showDocModal && (
                <div className="cl-modal-overlay" onClick={() => setShowDocModal(false)}>
                    <div className="cl-modal" onClick={e => e.stopPropagation()}>
                        <div className="cl-modal-header">
                            <h2>Upload Document</h2>
                            <button className="cl-modal-close" onClick={() => setShowDocModal(false)}>✕</button>
                        </div>
                        <form onSubmit={handleUploadDoc}>
                            <div className="cl-form-group">
                                <label>File <span className="required">*</span></label>
                                <div
                                    className="cl-file-drop"
                                    onClick={() => fileInputRef.current?.click()}
                                    onDragOver={e => e.preventDefault()}
                                    onDrop={e => { e.preventDefault(); setDocFile(e.dataTransfer.files[0]); }}
                                >
                                    {docFile ? (
                                        <div className="cl-file-selected">
                                            <span>{FILE_ICONS[docFile.name.split('.').pop()] || '📁'}</span>
                                            <span>{docFile.name}</span>
                                            <span className="cl-file-size">({(docFile.size / 1024).toFixed(1)} KB)</span>
                                        </div>
                                    ) : (
                                        <div className="cl-file-placeholder">
                                            <span className="cl-upload-icon">📤</span>
                                            <p>Click or drag a file here</p>
                                            <span className="cl-file-types">PDF, DOCX, TXT, CSV, XLSX</span>
                                        </div>
                                    )}
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept=".pdf,.docx,.txt,.csv,.xlsx"
                                        style={{ display: 'none' }}
                                        onChange={e => setDocFile(e.target.files[0])}
                                    />
                                </div>
                            </div>
                            <div className="cl-form-row">
                                <div className="cl-form-group">
                                    <label>Category</label>
                                    <input type="text" placeholder="e.g. Policies" value={docCategory} onChange={e => setDocCategory(e.target.value)} />
                                </div>
                                <div className="cl-form-group">
                                    <label>Tags (comma separated)</label>
                                    <input type="text" placeholder="e.g. hr, onboarding" value={docTags} onChange={e => setDocTags(e.target.value)} />
                                </div>
                            </div>
                            <div className="cl-modal-footer">
                                <button type="button" className="cl-btn-ghost" onClick={() => setShowDocModal(false)}>Cancel</button>
                                <button type="submit" className="cl-btn-primary" disabled={uploading || !docFile}>
                                    {uploading ? '⏳ Processing...' : '📤 Upload & Process'}
                                </button>
                            </div>
                            {uploadProgress && (
                                <div className="cl-upload-progress">
                                    <div className="cl-progress-bar-wrap">
                                        <div className={`cl-progress-bar ${uploading ? 'animating' : ''}`}></div>
                                    </div>
                                    <p className="cl-progress-text">{uploadProgress}</p>
                                </div>
                            )}
                            {uploadSummary && (
                                <div className="cl-upload-summary">
                                    <p>✅ {uploadSummary.message}</p>
                                    <div className="cl-summary-stats">
                                        <span>📝 {uploadSummary.textChunks || 0} text</span>
                                        <span>📊 {uploadSummary.tableChunks || 0} tables</span>
                                        <span>🖼️ {uploadSummary.imageChunks || 0} images</span>
                                    </div>
                                </div>
                            )}
                        </form>
                    </div>
                </div>
            )}
            {/* Chunks Modal */}
            {showChunksModal && (
                <div className="cl-modal-overlay" onClick={() => setShowChunksModal(false)}>
                    <div className="cl-modal cl-modal-large" onClick={e => e.stopPropagation()}>
                        <div className="cl-modal-header">
                            <h2>Document Chunks: {selectedDocName}</h2>
                            <button className="cl-modal-close" onClick={() => setShowChunksModal(false)}>✕</button>
                        </div>
                        <div className="cl-chunks-container">
                            {selectedDocChunks.length === 0 ? (
                                <p>No chunks found for this document.</p>
                            ) : selectedDocChunks.map((chunk, idx) => (
                                <div key={chunk._id} className="cl-chunk-item">
                                    <div className="cl-chunk-header">
                                        <span className="cl-chunk-idx">Chunk #{idx + 1}</span>
                                        <span className={`cl-chunk-type type-${chunk.type}`}>{chunk.type.toUpperCase()}</span>
                                        <span className="cl-chunk-section">{chunk.section}</span>
                                    </div>
                                    <div className="cl-chunk-body">
                                        <p>{chunk.content}</p>
                                    </div>
                                    <div className="cl-chunk-footer">
                                        <span className="cl-chunk-emb-info">Vector Size: {chunk.embedding?.length || 0} dimensions</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="cl-modal-footer">
                            <button className="cl-btn-primary" onClick={() => setShowChunksModal(false)}>Close</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ContentLibrary;
