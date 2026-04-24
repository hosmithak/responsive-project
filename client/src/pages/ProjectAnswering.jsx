import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail, updateProjectQuestion } from '../services/projectApi';
import './ProjectAnswering.css';

const ProjectAnswering = () => {
    const { id } = useParams();
    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeQuestionId, setActiveQuestionId] = useState(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        fetchData();
    }, [id]);

    const fetchData = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            setQuestions(data.questions || []);
            if (data.questions && data.questions.length > 0) {
                setActiveQuestionId(data.questions[0]._id);
            }
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleAnswerChange = (qId, value) => {
        setQuestions(prev => prev.map(q => 
            q._id === qId ? { ...q, refinedAnswer: value } : q
        ));
    };

    const handleToggleStatus = (qId) => {
        setQuestions(prev => prev.map(q => 
            q._id === qId ? { ...q, status: q.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED' } : q
        ));
    };

    const handleToggleLibrary = (qId) => {
        setQuestions(prev => prev.map(q => 
            q._id === qId ? { ...q, saveToLibrary: !q.saveToLibrary } : q
        ));
    };

    const handleSave = async (question, goToNext = false) => {
        setSaving(true);
        try {
            await updateProjectQuestion(question._id, {
                refinedAnswer: question.refinedAnswer || question.answer,
                status: question.status,
                saveToLibrary: question.saveToLibrary
            });
            
            if (goToNext) {
                const currentIndex = questions.findIndex(q => q._id === question._id);
                if (currentIndex < questions.length - 1) {
                    setActiveQuestionId(questions[currentIndex + 1]._id);
                }
            }
            // Optional: refresh data to ensure sync
        } catch (err) {
            alert('Failed to save answer');
        } finally {
            setSaving(false);
        }
    };

    const handleDownload = () => {
        if (project && project.rfpFile) {
            window.open(`http://localhost:5000${project.rfpFile}`, '_blank');
        }
    };

    if (loading) return <div>Loading Answering Page...</div>;

    return (
        <ProjectLayout project={project}>
            <div className="answering-view-container">
                <div className="answering-toolbar">
                    <div className="toolbar-left">
                        <div className="launcher-dots" onClick={() => window.history.back()}>
                            <div className="dot"></div><div className="dot"></div><div className="dot"></div>
                            <div className="dot"></div><div className="dot"></div><div className="dot"></div>
                            <div className="dot"></div><div className="dot"></div><div className="dot"></div>
                        </div>
                        <div className="project-info">
                            <div className="p-breadcrumb">Projects / <span className="p-name">{project?.name}</span></div>
                            <h2>Answering Page</h2>
                        </div>
                    </div>
                    <div className="toolbar-center">
                        <button className="btn-select-all">
                            <input type="checkbox" /> All Questions <span className="chevron">▼</span>
                        </button>
                        <button className="btn-arrow">↑</button>
                        <button className="btn-arrow">↓</button>
                    </div>
                    <div className="toolbar-right">
                        {project?.rfpFile && (
                            <button className="btn-download-rfp" onClick={handleDownload}>
                                📥 Download RFP (Excel)
                            </button>
                        )}
                        <div className="project-stats">
                            <span className="date">{project?.dueDate ? new Date(project.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No Date'}</span>
                            <span className="progress-badge">
                                ANSWERED {questions.length > 0 ? Math.round((questions.filter(q => q.status === 'COMPLETED').length / questions.length) * 100) : 0}%
                            </span>
                        </div>
                        <span className="icon">🔍</span>
                        <button className="btn-ask-header">Ask</button>
                    </div>
                </div>

                <div className="questionnaire-container">
                    <div className="section-header-row">
                        <input type="checkbox" />
                        <span className="num">1</span>
                        <span className="title">Solution Architecture Requirements</span>
                        <span className="progress-dot green"></span>
                        <span className="icon">▼</span>
                    </div>

                    <div className="questions-list">
                        {questions.length === 0 ? (
                            <div className="no-questions">No questions found in this project.</div>
                        ) : (
                            questions.map((q, idx) => (
                                <div key={q._id} className={`question-item-row ${activeQuestionId === q._id ? 'active' : ''}`}>
                                    <div className="q-header" onClick={() => setActiveQuestionId(q._id)}>
                                        <input type="checkbox" checked={q.status === 'COMPLETED'} readOnly />
                                        <span className="q-num">C2.1.1.{idx + 1}.</span>
                                        <span className="q-text">{q.question}</span>
                                        <div className="q-status-icons">
                                            <span className="icon lightbulb">💡</span>
                                            <span className="icon flag">🚩</span>
                                        </div>
                                    </div>

                                    {activeQuestionId === q._id && (
                                        <div className="q-active-body">
                                            <div className="body-top">
                                                <span className="label">Response</span>
                                                <span className="stats">Confidence: {q.confidence}%</span>
                                            </div>
                                            <div className="response-box">
                                                <div className="rich-editor-toolbar">
                                                    <span>✨</span> <span>⟲</span> <span>⟳</span> | <span>B</span> <span>I</span> <span>U</span> <span>Styles</span> | <span>A</span> <span>⁝</span> <span>⁝</span> | <span>🔍</span> <span>⟨/⟩</span> <span>⚐</span>
                                                </div>
                                                <textarea 
                                                    className="response-area" 
                                                    value={q.refinedAnswer || q.answer || ''}
                                                    onChange={(e) => handleAnswerChange(q._id, e.target.value)}
                                                />
                                            </div>
                                            <div className="comment-section">
                                                <span className="label">Comment</span>
                                                <div className="comment-box">
                                                    {q.answer}
                                                </div>
                                            </div>
                                            <div className="body-footer">
                                                <div className="footer-left">
                                                    <span className="icon">🔗</span>
                                                    <label className="toggle-label">
                                                        Save in library
                                                        <input 
                                                            type="checkbox" 
                                                            checked={!!q.saveToLibrary} 
                                                            onChange={() => handleToggleLibrary(q._id)} 
                                                        />
                                                        <span className="slider"></span>
                                                    </label>
                                                    <span className="icon">⚙️</span>
                                                </div>
                                                <div className="footer-right">
                                                    <label className="toggle-label">
                                                        Answered
                                                        <input 
                                                            type="checkbox" 
                                                            checked={q.status === 'COMPLETED'} 
                                                            onChange={() => handleToggleStatus(q._id)}
                                                        />
                                                        <span className="slider"></span>
                                                    </label>
                                                    <button 
                                                        className="btn-save-outline" 
                                                        onClick={() => handleSave(q)}
                                                        disabled={saving}
                                                    >
                                                        {saving ? '...' : 'Save'}
                                                    </button>
                                                    <button 
                                                        className="btn-save-solid" 
                                                        onClick={() => handleSave(q, true)}
                                                        disabled={saving}
                                                    >
                                                        {saving ? '...' : 'Save and Next'}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectAnswering;
