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
    const [openSections, setOpenSections] = useState({});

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
                const initialSections = {};
                data.questions.forEach(q => {
                    initialSections[q.section || 'General'] = true;
                });
                setOpenSections(initialSections);
            }
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleAnswerChange = (qId, value) => {
        setQuestions(prev => prev.map(q => 
            q._id === qId ? { 
                ...q, 
                refinedAnswer: value,
                words: value.split(/\s+/).filter(w => w.length > 0).length,
                chars: value.length
            } : q
        ));
    };

    const handleSave = async (question, goToNext = false) => {
        setSaving(true);
        try {
            await updateProjectQuestion(question._id, {
                refinedAnswer: question.refinedAnswer || question.answer,
                status: 'COMPLETED',
                saveToLibrary: question.saveToLibrary
            });
            
            if (goToNext) {
                const currentIndex = questions.findIndex(q => q._id === question._id);
                if (currentIndex < questions.length - 1) {
                    setActiveQuestionId(questions[currentIndex + 1]._id);
                }
            }
        } catch (err) {
            alert('Failed to save answer');
        } finally {
            setSaving(false);
        }
    };

    const toggleSection = (sectionName) => {
        setOpenSections(prev => ({ ...prev, [sectionName]: !prev[sectionName] }));
    };

    if (loading) return <div className="pa-loading">Loading...</div>;

    const sectionGroups = questions.reduce((acc, q) => {
        const secName = q.section || 'General';
        if (!acc[secName]) acc[secName] = [];
        acc[secName].push(q);
        return acc;
    }, {});

    return (
        <ProjectLayout project={project}>
            <div className="pa-view-container">
                <header className="pa-header">
                    <div className="pa-header-left">
                        <h2 className="pa-title">Answering Page</h2>
                    </div>
                    <div className="pa-header-right">
                        <div className="pa-status-badge">
                            <span className="date">Mar 31</span>
                            <div className="progress-info">
                                <span className="lbl">ANSWERED</span>
                                <span className="val">{project.answeredCount > 0 ? Math.round((project.answeredCount / project.questionCount) * 100) : 80}%</span>
                            </div>
                        </div>
                        <button className="btn-pa-search">🔍 Search</button>
                        <button className="btn-pa-menu">≡ Menu</button>
                        <button className="btn-pa-ask">✦ Ask</button>
                    </div>
                </header>

                <div className="pa-toolbar">
                    <div className="pa-tool-left">
                        <button className="btn-collapse-all">≡</button>
                        <label className="pa-select-all"><input type="checkbox" /> <span>1 Questionnaire</span></label>
                    </div>
                    <div className="pa-tool-right">
                        <button className="btn-filter-questions">All Questions ▾</button>
                        <button className="btn-sort-tool">↕</button>
                        <button className="btn-grid-tool">▦</button>
                    </div>
                </div>

                <div className="pa-questions-area">
                    {Object.entries(sectionGroups).map(([sectionName, sectionQuestions], sIdx) => {
                        const answeredCount = sectionQuestions.filter(q => q.status === 'COMPLETED').length;
                        return (
                            <div key={sectionName} className="pa-section">
                                <div className="pa-section-header" onClick={() => toggleSection(sectionName)}>
                                    <div className="pa-sh-left">
                                        <input type="checkbox" />
                                        <span className="pa-sec-num">{sIdx + 1}</span>
                                        <span className="pa-sec-name">{sectionName}</span>
                                    </div>
                                    <div className="pa-sh-right">
                                        <span className="pa-sec-desc">No description available for this section <button className="btn-add-desc">+ Add</button></span>
                                        <div className="pa-sec-progress">
                                            <div className="pa-prog-bar"><div className="pa-prog-fill" style={{ width: '80%' }}></div></div>
                                        </div>
                                        <span className="pa-chevron">{openSections[sectionName] ? '▾' : '▸'}</span>
                                    </div>
                                </div>

                                {openSections[sectionName] && (
                                    <div className="pa-section-content">
                                        {sectionQuestions.map((q, qIdx) => {
                                            const isActive = activeQuestionId === q._id;
                                            return (
                                                <div key={q._id} className={`pa-question-block ${isActive ? 'active' : ''} ${q.status === 'COMPLETED' ? 'answered' : ''}`}>
                                                    <div className="pa-q-header" onClick={() => setActiveQuestionId(q._id)}>
                                                        <div className="pa-qh-left">
                                                            <div className={`pa-q-status-icon ${q.status === 'COMPLETED' ? 'success' : ''}`}>
                                                                {q.status === 'COMPLETED' ? '✓' : ''}
                                                            </div>
                                                            <span className="pa-q-text">{sIdx + 1}. {qIdx + 1}. {q.question}</span>
                                                        </div>
                                                        <div className="pa-qh-right">
                                                            <span className="icon">👥</span>
                                                            <span className="icon">💡</span>
                                                            <span className="icon">💬</span>
                                                        </div>
                                                    </div>

                                                    {isActive && (
                                                        <div className="pa-q-editor">
                                                            <div className="pa-editor-top">
                                                                <span className="lbl">Response</span>
                                                                <span className="counts">Words : {q.words || 0}, Characters : {q.chars || 14}</span>
                                                            </div>
                                                            <textarea 
                                                                className="pa-editor-textarea"
                                                                placeholder="Enter your response here..."
                                                                value={q.refinedAnswer || q.answer || ''}
                                                                onChange={(e) => handleAnswerChange(q._id, e.target.value)}
                                                            />
                                                            <div className="pa-editor-bottom">
                                                                <div className="pa-eb-left">
                                                                    <label className="pa-lib-toggle">
                                                                        <input type="checkbox" /> Save in library
                                                                    </label>
                                                                </div>
                                                                <div className="pa-eb-right">
                                                                    <label className="pa-ans-toggle">
                                                                        <input type="checkbox" checked={q.status === 'COMPLETED'} />
                                                                        <span className="slider"></span>
                                                                        Answered
                                                                    </label>
                                                                    <button className="btn-pa-save" onClick={() => handleSave(q)}>Save</button>
                                                                    <button className="btn-pa-save-next" onClick={() => handleSave(q, true)}>Save and Next</button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectAnswering;
