import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getProjectDetail } from '../services/projectApi';
import './ProjectAiReview.css';

const ProjectAiReview = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();

    const [project, setProject] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeSectionIdx, setActiveSectionIdx] = useState(0);
    const [generating, setGenerating] = useState(true);
    
    // Stats
    const [stats, setStats] = useState({
        applied: 0,
        discarded: 0,
        notReviewed: 0,
        notFound: 0,
        percent: 0
    });

    const mockSections = [
        { name: "1. Selection of Cloud Service Providers", questions: [] },
        { name: "2. Data Ownership and Data Localization", questions: [] },
        { name: "3. Responsibility of the Regulated Entity", questions: [
            { id: 1, text: "1. There should be a defined SOD with respect to all activities of the cloud services between the RE and CSP.", answer: "" },
            { id: 2, text: "2. In the event of a managed service provider or System Integrator being involved in procurement of cloud services there should be clear defined SOD with respect to MSP/SI and the same shall be included in the agreement", answer: "" }
        ] },
        { name: "4. Due Diligence by the Regulated Entity", questions: [] },
        { name: "5. Security Controls", questions: [
            { id: 1, text: "1. Necessarry security control assesment by RE for the respective CSP should consider the below mentioned key points include: Subcontractor / sub-processor security management:...", answer: "" },
            { id: 2, text: "2. Vulnerability Management and Patch Management", answer: "" },
            { id: 3, text: "3. Monitoring", answer: "" },
            { id: 4, text: "4. Incident Management", answer: "" },
            { id: 5, text: "5. Secure Key Management", answer: "" },
            { id: 6, text: "6. Privilige account management with MFA", answer: "" }
        ] },
        { name: "6. Contractual and Regulatory...", questions: [] },
        { name: "7. BCP, Disaster Recovery & Cyber...", questions: [] },
        { name: "8. VAPT report to be shared wi...", questions: [] }
    ];

    const [currentSections, setCurrentSections] = useState(mockSections);

    useEffect(() => {
        fetchProject();
        // Simulate initial writing state then show answers
        const timer = setTimeout(() => {
            setGenerating(false);
            provideAnswers();
            setStats(prev => ({ ...prev, percent: 70, notReviewed: 8 }));
        }, 3000);
        return () => clearTimeout(timer);
    }, [id]);

    const fetchProject = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const provideAnswers = () => {
        const updated = [...currentSections];
        // Populate Section 3
        updated[2].questions = updated[2].questions.map(q => ({
            ...q,
            answer: "Based on our compliance documents, Darwinbox ensures a strictly defined Segregation of Duties (SOD) for all cloud operations. This is verified annually through SOC2 Type II audits."
        }));
        // Populate Section 5
        updated[4].questions = updated[4].questions.map(q => ({
            ...q,
            answer: `Darwinbox operates a formal threat, vulnerability, and patch management program that combines routine scanning and penetration testing, risk-based prioritization, and timely remediation of identified vulnerabilities.`
        }));
        setCurrentSections(updated);
    };

    const handleApply = (secIdx, qIdx) => {
        setStats(prev => ({ ...prev, applied: prev.applied + 1, notReviewed: prev.notReviewed - 1 }));
        // Logic to "apply" would go here
    };

    const handleDiscard = (secIdx, qIdx) => {
        setStats(prev => ({ ...prev, discarded: prev.discarded + 1, notReviewed: prev.notReviewed - 1 }));
    };

    if (loading) return <div>Loading AI Review...</div>;

    const activeSection = currentSections[activeSectionIdx];

    return (
        <div className="ai-review-page">
            <header className="ai-review-header">
                <div className="ai-review-title">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: '1.2rem', cursor: 'pointer' }} onClick={() => navigate(`/projects/${id}/sections`)}>←</span>
                        <div style={{ width: 32, height: 32, background: '#76bc21', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
                            </svg>
                        </div>
                        <div>
                            <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 700 }}>PROJECTS / SECTIONS / {project?.name || 'TEST123'}</div>
                            <h1>AI Draft: Review Answers</h1>
                        </div>
                    </div>
                </div>

                <div className="ai-review-stats">
                    <div className="stat-item">
                        <span className="stat-label">Answers Found</span>
                        <span className="stat-value green">ⓘ {stats.percent}%</span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-label">Reviewed</span>
                        <span className="stat-value">{stats.applied + stats.discarded} of {stats.applied + stats.discarded + stats.notReviewed}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button style={{ border: 'none', background: '#f1f5f9', width: 32, height: 32, borderRadius: 4 }}>-</button>
                        <button style={{ border: 'none', background: '#f1f5f9', width: 32, height: 32, borderRadius: 4 }}>✕</button>
                    </div>
                </div>
            </header>

            <main className="ai-review-content">
                <div className="review-section-card">
                    <div className="section-card-header">
                        <div className="section-card-title">
                            <span style={{ fontSize: '1.2rem' }}>☰</span>
                            {activeSection.name}
                        </div>
                        <div className="section-card-meta">
                            <div className="meta-pill"><div className="dot" style={{ background: '#10b981' }}></div> Applied {stats.applied}</div>
                            <div className="meta-pill"><div className="dot" style={{ background: '#ef4444' }}></div> Discarded {stats.discarded}</div>
                            <div className="meta-pill"><div className="dot" style={{ background: '#64748b' }}></div> Not Reviewed {stats.notReviewed}</div>
                            <div className="meta-pill"><div className="dot" style={{ background: '#cbd5e1' }}></div> Not Found 0</div>
                            <button style={{ background: 'none', border: 'none', color: '#64748b', fontWeight: 700, fontSize: '0.75rem' }}>⛶ Expand All</button>
                        </div>
                    </div>

                    <table className="review-table">
                        <thead>
                            <tr>
                                <th style={{ width: 40 }}><input type="checkbox" /></th>
                                <th className="col-q">Questions</th>
                                <th className="col-status">Status</th>
                                <th className="col-icons"></th>
                                <th className="col-a">Answers</th>
                            </tr>
                        </thead>
                        <tbody>
                            {activeSection.questions.length === 0 ? (
                                <tr><td colSpan="5" style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>No questions in this section.</td></tr>
                            ) : (
                                activeSection.questions.map((q, idx) => (
                                    <tr key={idx}>
                                        <td><input type="checkbox" /></td>
                                        <td className="col-q">{q.text}</td>
                                        <td className="col-status">
                                            {!generating && q.answer && <span style={{ fontSize: '1.2rem' }}>🕒</span>}
                                        </td>
                                        <td className="col-icons">
                                            <div style={{ display: 'flex', gap: 12, opacity: 0.4 }}>
                                                <span>🏳</span>
                                                <span>🗒</span>
                                            </div>
                                        </td>
                                        <td className="col-a">
                                            {generating ? (
                                                <div className="ai-writing">✦ AI is writing...</div>
                                            ) : (
                                                <div>
                                                    {q.answer}
                                                    <div className="answer-actions">
                                                        <button className="btn-answer-action apply" onClick={() => handleApply(activeSectionIdx, idx)}>Apply</button>
                                                        <button className="btn-answer-action discard" onClick={() => handleDiscard(activeSectionIdx, idx)}>Discard</button>
                                                    </div>
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </main>

            <nav className="ai-review-bottom-nav">
                <button style={{ border: 'none', background: 'none', color: '#94a3b8', fontSize: '1.2rem' }}>‹</button>
                {currentSections.map((sec, idx) => (
                    <div 
                        key={idx} 
                        className={`nav-section-item ${activeSectionIdx === idx ? 'active' : ''}`}
                        onClick={() => setActiveSectionIdx(idx)}
                    >
                        <div className="circle">
                            {idx === 2 || idx === 4 ? '◔' : ''}
                        </div>
                        {sec.name}
                    </div>
                ))}
                <button style={{ border: 'none', background: 'none', color: '#94a3b8', fontSize: '1.2rem' }}>›</button>
            </nav>

            <div style={{ position: 'fixed', bottom: 70, width: '100%', textAlign: 'center', fontSize: '0.7rem', color: '#94a3b8' }}>
                Responsive AI can make mistakes. Verify critical information for accuracy.
            </div>
        </div>
    );
};

export default ProjectAiReview;
