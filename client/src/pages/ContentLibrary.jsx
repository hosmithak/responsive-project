import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
    searchLibrary, createQAPair, updateQAPair, deleteQAPair,
    uploadDocument, deleteDocument, getDocumentChunks
} from '../services/libraryApi';
import GlobalLayout from '../components/GlobalLayout';
import './ContentLibrary.css';

const FILE_ICONS = {
    pdf: '📕', docx: '📘', txt: '📄', csv: '📊', xlsx: '📗', default: '📁'
};

const ContentLibrary = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const fileInputRef = useRef(null);

    const [activeTab, setActiveTab] = useState('qa');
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
    const [docFiles, setDocFiles] = useState([]);
    const [docCategory, setDocCategory] = useState('General');
    const [docTags, setDocTags] = useState('');
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    const [uploadSummary, setUploadSummary] = useState(null);
    const [uploadResults, setUploadResults] = useState([]);

    // Chunks Modal
    const [showChunksModal, setShowChunksModal] = useState(false);
    const [showBulkModal, setShowBulkModal] = useState(false);
    const [selectedDocChunks, setSelectedDocChunks] = useState([]);
    const [selectedDocName, setSelectedDocName] = useState('');
    const [bulkFile, setBulkFile] = useState(null);

    // Filtering
    const [selectedCategories, setSelectedCategories] = useState([]);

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
        fetchContent({ q: searchQuery, category: selectedCategories.join(',') });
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
        if (!docFiles || docFiles.length === 0) return alert('Please select at least one file');
        setUploading(true);
        setUploadResults([]);

        const total = docFiles.length;
        const results = [];

        for (let i = 0; i < total; i++) {
            const file = docFiles[i];
            setUploadProgress(`📤 Uploading ${i + 1} of ${total}: ${file.name}...`);
            try {
                const result = await uploadDocument(file, docCategory, docTags);
                results.push({
                    name: file.name,
                    status: 'success',
                    defaultChunks: result?.defaultChunks ?? 0,
                    doclingChunks: result?.doclingChunks ?? 0,
                });
            } catch (err) {
                console.error(`Upload failed for ${file.name}:`, err);
                results.push({
                    name: file.name,
                    status: 'failed',
                    error: err?.response?.data?.message || err?.message || 'Upload failed',
                });
            }
            setUploadResults([...results]);
        }

        const successCount = results.filter(r => r.status === 'success').length;
        setUploadProgress(`✅ Processed ${successCount} of ${total} document${total > 1 ? 's' : ''}`);
        setUploadSummary({ total, successCount, failedCount: total - successCount });

        // Refresh list immediately so newly uploaded docs are visible
        fetchContent();

        setTimeout(() => {
            setShowDocModal(false);
            setUploadSummary(null);
            setUploadProgress('');
            setUploadResults([]);
            setDocFiles([]);
            setUploading(false);
        }, 2500);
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
        if (!window.confirm('Delete this document?')) return;
        try { await deleteDocument(id); fetchContent(); }
        catch { alert('Delete failed'); }
    };

    const handleCopy = (text) => {
        navigator.clipboard.writeText(text);
        const el = document.getElementById('copy-toast');
        if (el) { el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 1500); }
    };

    const openEditQA = (qa) => {
        setEditingQA(qa);
        setNewQA({ question: qa.question, answer: qa.answer, category: qa.category || 'General', tags: (qa.tags || []).join(', ') });
        setShowQAModal(true);
    };

    const tabs = [
        { id: 'qa', label: `Q&A Pairs (${qas.length})` },
        { id: 'docs', label: `Documents (${docs.length})` }
    ];

    return (
        <GlobalLayout 
            title="Content Library" 
            subtitle="Central repository for your standard responses and reference material."
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
        >
            <div className="cl-content-area">
                <div className="cl-toolbar-shelf">
                    <div className="cl-search-filter">
                        <div className="cl-omni-search">
                            <span className="search-icon">🔍</span>
                            <input 
                                type="text" 
                                placeholder="Search library..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && handleSearch(e)}
                            />
                        </div>
                        <select className="cl-filter-select" onChange={(e) => fetchContent({ category: e.target.value })}>
                            <option value="">All Categories</option>
                            <option value="Security">Security</option>
                            <option value="HR">HR</option>
                            <option value="General">General</option>
                        </select>
                    </div>

                    <div className="cl-actions-group">
                        <div className="cl-new-wrapper">
                            <button className="cl-btn-new" onClick={() => setShowNewDropdown(!showNewDropdown)}>+ New Item ▼</button>
                            {showNewDropdown && (
                                <div className="cl-new-dropdown">
                                    <div className="dropdown-item" onClick={() => { setShowQAModal(true); setShowNewDropdown(false); }}>
                                        <strong>Q&A Pair</strong>
                                        <span>Add a single response</span>
                                    </div>
                                    <div className="dropdown-item" onClick={() => { setShowBulkModal(true); setShowNewDropdown(false); }}>
                                        <strong>Q&As from File</strong>
                                        <span>Bulk import CSV/Excel</span>
                                    </div>
                                    <div className="dropdown-item" onClick={() => { setShowDocModal(true); setShowNewDropdown(false); }}>
                                        <strong>Document</strong>
                                        <span>Upload for RAG analysis</span>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="cl-btn-ask" onClick={() => navigate('/chat')}>✨ Ask AI Assistant</button>
                    </div>
                </div>

                <div className="cl-results">
                    {loading ? (
                        <div className="cl-loading">Loading library...</div>
                    ) : activeTab === 'qa' ? (
                        <div className="cl-qa-list">
                            {qas.length === 0 ? (
                                <div className="cl-empty">No results found.</div>
                            ) : (
                                qas.map(qa => (
                                    <div key={qa._id} className="cl-qa-card">
                                        <div className="card-header">
                                            <span className="card-category">{qa.category || 'General'}</span>
                                            <div className="card-actions">
                                                <button onClick={() => handleCopy(qa.answer)}>📋</button>
                                                <button onClick={() => openEditQA(qa)}>✏️</button>
                                                <button onClick={() => handleDeleteQA(qa._id)}>🗑️</button>
                                            </div>
                                        </div>
                                        <div className="card-body">
                                            <h3 className="card-question">{qa.question}</h3>
                                            <p className="card-answer">{qa.answer}</p>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    ) : (
                        <div className="cl-docs-grid">
                            {docs.length === 0 ? (
                                <div className="cl-empty">No documents found.</div>
                            ) : (
                                docs.map(doc => (
                                    <div key={doc._id} className="cl-doc-card">
                                        <div className="doc-icon">{FILE_ICONS[doc.filename.split('.').pop()] || '📄'}</div>
                                        <div className="doc-info">
                                            <h4 className="doc-name">{doc.filename}</h4>
                                            <p className="doc-meta">{doc.category} • {new Date(doc.createdAt).toLocaleDateString()}</p>
                                        </div>
                                        <div className="doc-actions">
                                            <button onClick={() => handleViewChunks(doc)}>View Chunks</button>
                                            <button className="delete" onClick={() => handleDeleteDoc(doc._id)}>🗑️</button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Modals and Toasts (Keeping existing implementations) */}
            <div id="copy-toast" className="cl-toast">Copied!</div>

            {/* Q&A Modal */}
            {showQAModal && (
                <div className="cl-modal-overlay" onClick={() => setShowQAModal(false)}>
                    <div className="cl-modal" onClick={e => e.stopPropagation()}>
                        <h2>{editingQA ? 'Edit' : 'New'} Q&A Pair</h2>
                        <form onSubmit={handleCreateQA}>
                            <input type="text" placeholder="Question" required value={newQA.question} onChange={e => setNewQA({ ...newQA, question: e.target.value })} />
                            <textarea placeholder="Answer" rows={5} required value={newQA.answer} onChange={e => setNewQA({ ...newQA, answer: e.target.value })} />
                            <input type="text" placeholder="Category" value={newQA.category} onChange={e => setNewQA({ ...newQA, category: e.target.value })} />
                            <div className="modal-actions">
                                <button type="button" onClick={() => setShowQAModal(false)}>Cancel</button>
                                <button type="submit" className="btn-primary">Save</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Doc Modal */}
            {showDocModal && (
                <div
                    className="cl-modal-overlay"
                    onClick={() => {
                        if (uploading) return;
                        setShowDocModal(false);
                        setDocFiles([]);
                        setUploadProgress('');
                        setUploadResults([]);
                        setUploadSummary(null);
                    }}
                >
                    <div className="cl-modal" onClick={e => e.stopPropagation()}>
                        <h2>Upload Document{docFiles.length > 1 ? 's' : ''}</h2>
                        <form onSubmit={handleUploadDoc}>
                            <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                onChange={e => {
                                    const files = Array.from(e.target.files || []);
                                    // Append to existing selection so users can add files in batches
                                    setDocFiles(prev => {
                                        const existingKeys = new Set(prev.map(f => `${f.name}-${f.size}`));
                                        const merged = [...prev];
                                        for (const f of files) {
                                            const k = `${f.name}-${f.size}`;
                                            if (!existingKeys.has(k)) {
                                                merged.push(f);
                                                existingKeys.add(k);
                                            }
                                        }
                                        return merged;
                                    });
                                    // Reset native input so selecting the same file again still triggers change
                                    e.target.value = '';
                                }}
                                required={docFiles.length === 0}
                            />

                            {docFiles.length > 0 && (
                                <div className="cl-selected-files">
                                    <div className="cl-selected-files-header">
                                        <span>{docFiles.length} file{docFiles.length > 1 ? 's' : ''} selected</span>
                                        {!uploading && (
                                            <button
                                                type="button"
                                                className="cl-clear-files"
                                                onClick={() => setDocFiles([])}
                                            >
                                                Clear all
                                            </button>
                                        )}
                                    </div>
                                    <ul className="cl-file-list">
                                        {docFiles.map((file, idx) => {
                                            const ext = file.name.split('.').pop().toLowerCase();
                                            const result = uploadResults[idx];
                                            return (
                                                <li key={`${file.name}-${file.size}-${idx}`} className="cl-file-item">
                                                    <span className="cl-file-icon">{FILE_ICONS[ext] || FILE_ICONS.default}</span>
                                                    <span className="cl-file-name" title={file.name}>{file.name}</span>
                                                    <span className="cl-file-size">{(file.size / 1024).toFixed(1)} KB</span>
                                                    {result && (
                                                        <span className={`cl-file-status ${result.status}`}>
                                                            {result.status === 'success' ? '✅' : '❌'}
                                                        </span>
                                                    )}
                                                    {!uploading && !result && (
                                                        <button
                                                            type="button"
                                                            className="cl-file-remove"
                                                            onClick={() =>
                                                                setDocFiles(prev => prev.filter((_, i) => i !== idx))
                                                            }
                                                            aria-label={`Remove ${file.name}`}
                                                        >
                                                            ✕
                                                        </button>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}

                            <input
                                type="text"
                                placeholder="Category"
                                value={docCategory}
                                onChange={e => setDocCategory(e.target.value)}
                                disabled={uploading}
                            />
                            {uploadProgress && <div className="progress-text">{uploadProgress}</div>}
                            <div className="modal-actions">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (uploading) return;
                                        setShowDocModal(false);
                                        setDocFiles([]);
                                        setUploadProgress('');
                                        setUploadResults([]);
                                        setUploadSummary(null);
                                    }}
                                    disabled={uploading}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn-primary" disabled={uploading || docFiles.length === 0}>
                                    {uploading
                                        ? 'Uploading...'
                                        : `Upload${docFiles.length > 1 ? ` (${docFiles.length})` : ''}`}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            
            {/* Chunks Modal */}
            {showChunksModal && (
                <div className="cl-modal-overlay" onClick={() => setShowChunksModal(false)}>
                    <div className="cl-modal cl-modal-large" onClick={e => e.stopPropagation()}>
                        <h2>Chunks: {selectedDocName}</h2>
                        <div className="chunks-list">
                            {selectedDocChunks.map((chunk, idx) => (
                                <div key={chunk._id} className="chunk-item">
                                    <div className="chunk-header">#{idx+1} | {chunk.type}</div>
                                    <p>{chunk.content}</p>
                                </div>
                            ))}
                        </div>
                        <button onClick={() => setShowChunksModal(false)}>Close</button>
                    </div>
                </div>
            )}
        </GlobalLayout>
    );
};

export default ContentLibrary;
