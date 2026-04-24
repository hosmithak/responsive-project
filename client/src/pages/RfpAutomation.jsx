import React, { useState } from 'react';
import axios from 'axios';
import './RfpAutomation.css';

const RfpAutomation = () => {
    const [file, setFile] = useState(null);
    const [pastedText, setPastedText] = useState('');
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('upload'); // 'upload' or 'paste'

    const handleFileUpload = async (e) => {
        const selectedFile = e.target.files[0];
        if (!selectedFile) return;
        setFile(selectedFile);
    };

    const processUpload = async () => {
        if (!file) return alert('Please select a file');
        
        setLoading(true);
        const formData = new FormData();
        formData.append('file', file);

        try {
            const token = localStorage.getItem('token');
            const res = await axios.post('http://localhost:5000/api/rfp/upload', formData, {
                headers: { 
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data'
                }
            });
            setQuestions(res.data.questions);
        } catch (err) {
            console.error(err);
            alert('Failed to extract questions from file');
        } finally {
            setLoading(false);
        }
    };

    const processPasted = async () => {
        if (!pastedText.trim()) return alert('Please paste some text');

        setLoading(true);
        try {
            const token = localStorage.getItem('token');
            const res = await axios.post('http://localhost:5000/api/rfp/process-pasted', { text: pastedText }, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            setQuestions(res.data.questions);
        } catch (err) {
            console.error(err);
            alert('Failed to process pasted text');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="rfp-automation-container">
            <header className="rfp-header">
                <h1>⚡ RFP Automation</h1>
                <p>Extract and clean questions from documents or raw text instantly.</p>
            </header>

            <div className="rfp-tabs">
                <button 
                    className={`rfp-tab ${activeTab === 'upload' ? 'active' : ''}`}
                    onClick={() => setActiveTab('upload')}
                >
                    📁 Upload Document
                </button>
                <button 
                    className={`rfp-tab ${activeTab === 'paste' ? 'active' : ''}`}
                    onClick={() => setActiveTab('paste')}
                >
                    ✍️ Paste Questions
                </button>
            </div>

            <main className="rfp-main-content">
                {activeTab === 'upload' ? (
                    <div className="rfp-upload-section">
                        <div className="upload-box">
                            <input 
                                type="file" 
                                id="rfp-file" 
                                onChange={handleFileUpload} 
                                accept=".pdf,.txt,.csv"
                                className="hidden-input"
                            />
                            <label htmlFor="rfp-file" className="upload-label">
                                {file ? `📄 ${file.name}` : 'Click to select PDF or TXT file'}
                            </label>
                            <button 
                                className="btn-process" 
                                onClick={processUpload}
                                disabled={loading || !file}
                            >
                                {loading ? 'Processing...' : 'Extract Questions'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="rfp-paste-section">
                        <textarea 
                            className="paste-area"
                            placeholder="Paste your questions here... (one per line or raw RFP text)"
                            value={pastedText}
                            onChange={(e) => setPastedText(e.target.value)}
                        />
                        <button 
                            className="btn-process" 
                            onClick={processPasted}
                            disabled={loading || !pastedText.trim()}
                        >
                            {loading ? 'Processing...' : 'Clean Questions'}
                        </button>
                    </div>
                )}

                {questions.length > 0 && (
                    <div className="rfp-results">
                        <div className="results-header">
                            <h3>Extracted Questions ({questions.length})</h3>
                            <button className="btn-copy" onClick={() => {
                                navigator.clipboard.writeText(questions.join('\n'));
                                alert('Copied to clipboard!');
                            }}>Copy All</button>
                        </div>
                        <ul className="questions-list">
                            {questions.map((q, idx) => (
                                <li key={idx} className="question-item">
                                    <span className="q-idx">{idx + 1}</span>
                                    <p className="q-text">{q}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </main>
        </div>
    );
};

export default RfpAutomation;
