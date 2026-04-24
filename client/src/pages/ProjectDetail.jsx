import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getProjectDetail, searchUsers } from '../services/projectApi';
import { updateQuestion, bulkUpdateQuestions } from '../services/workApi';
import './Projects.css';
import './MyWork.css';

const ProjectDetail = () => {
    const { id } = useParams();
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [project, setProject] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState(null);
    const [editValue, setEditValue] = useState('');
    const [selectedIds, setSelectedIds] = useState([]);

    useEffect(() => {
        fetchData();
    }, [id]);

    const fetchData = async () => {
        try {
            const data = await getProjectDetail(id);
            setProject(data.project);
            setQuestions(data.questions);

            const userList = await searchUsers();
            setUsers(userList);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleAssign = async (qId, uId) => {
        try {
            await updateQuestion(qId, { assignedTo: uId });
            fetchData();
        } catch (err) {
            alert('Failed to assign user');
        }
    };

    const handleStatus = async (qId, status) => {
        try {
            await updateQuestion(qId, { status });
            fetchData();
        } catch (err) {
            alert('Failed to update status');
        }
    };

    const handleSaveAnswer = async (qId) => {
        try {
            await updateQuestion(qId, { refinedAnswer: editValue, status: 'COMPLETED' });
            setEditingId(null);
            fetchData();
        } catch (err) {
            alert('Failed to save answer');
        }
    };

    const handleBulkStatus = async (status) => {
        if (selectedIds.length === 0) return;
        try {
            await bulkUpdateQuestions(selectedIds, { status });
            setSelectedIds([]);
            fetchData();
        } catch (err) {
            alert('Bulk update failed');
        }
    };

    const handleBulkAssign = async (uId) => {
        if (selectedIds.length === 0) return;
        try {
            await bulkUpdateQuestions(selectedIds, { assignedTo: uId });
            setSelectedIds([]);
            fetchData();
        } catch (err) {
            alert('Bulk assignment failed');
        }
    };

    const toggleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === questions.length) setSelectedIds([]);
        else setSelectedIds(questions.map(q => q._id));
    };

    const handleLogout = () => { logout(); navigate('/login'); };

    if (loading) return <div className="loading">Loading project...</div>;
    if (!project) return <div className="error">Project not found</div>;

    const completionRate = questions.length > 0
        ? Math.round((questions.filter(q => q.status === 'COMPLETED').length / questions.length) * 100)
        : 0;

    return (
        <main className="projects-main">
            <header className="project-detail-header">
                <div className="header-top">
                    <button className="btn-ghost" onClick={() => navigate('/my-work')}>← Back to My Work</button>
                    <div className="project-status-large">
                        <span className="completion-label">Overall Completion: {completionRate}%</span>
                        <div className="progress-bar-large">
                            <div className="progress-fill" style={{ width: `${completionRate}%` }} />
                        </div>
                    </div>
                </div>
                <h1>{project.name}</h1>
                <p>{project.description}</p>
                <div className="members-stack">
                    {project.members && project.members.map(m => (
                        <span key={m._id} title={m.email} className="member-initial">
                            {m.name ? m.name[0].toUpperCase() : m.email[0].toUpperCase()}
                        </span>
                    ))}
                </div>
            </header>

            <div className="bulk-actions-bar">
                <div className="selection-stats">
                    <span>{selectedIds.length} Selected</span>
                </div>
                <div className="action-buttons">
                    <button className="btn-secondary" disabled={selectedIds.length === 0} onClick={() => handleBulkStatus('COMPLETED')}>Mark Completed</button>
                    <select
                        className="assign-select-bulk"
                        disabled={selectedIds.length === 0}
                        onChange={(e) => handleBulkAssign(e.target.value)}
                        value=""
                    >
                        <option value="" disabled>Assign to...</option>
                        {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
                    </select>
                </div>
            </div>

            <section className="rfp-card table-card">
                <table className="work-table results-table">
                    <thead>
                        <tr>
                            <th>
                                <input type="checkbox" checked={selectedIds.length === questions.length && questions.length > 0} onChange={toggleSelectAll} />
                            </th>
                            <th>Question</th>
                            <th>Collaborator</th>
                            <th>Status</th>
                            <th>Confidence</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {questions.map((q) => (
                            <tr key={q._id} className={selectedIds.includes(q._id) ? 'selected-row' : ''}>
                                <td>
                                    <input type="checkbox" checked={selectedIds.includes(q._id)} onChange={() => toggleSelect(q._id)} />
                                </td>
                                <td className="td-question">
                                    <div className="q-text">{q.question}</div>
                                    {editingId === q._id ? (
                                        <div className="edit-box">
                                            <textarea
                                                value={editValue}
                                                onChange={e => setEditValue(e.target.value)}
                                                className="edit-textarea"
                                            />
                                            <div className="edit-actions-row">
                                                <button onClick={() => handleSaveAnswer(q._id)} className="btn-save">Save</button>
                                                <button onClick={() => setEditingId(null)} className="btn-cancel">Cancel</button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="q-answer-preview">
                                            <div className="ans-text">
                                                {q.refinedAnswer || <span className="no-ans">No answer yet</span>}
                                            </div>
                                            {q.source && q.source !== 'none' && (
                                                <div className="ans-metadata">
                                                    <span className={`source-badge ${q.source}`}>
                                                        {q.source === 'content_library' ? '📚 From Library' : '📄 From Documents'}
                                                    </span>
                                                    {q.references && q.references.length > 0 && (
                                                        <div className="ans-refs">
                                                            {q.references.map((ref, idx) => (
                                                                <span key={idx} className="ref-chip" title={ref}>
                                                                    {ref}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </td>
                                <td>
                                    <select
                                        value={q.assignedTo?._id || ''}
                                        onChange={(e) => handleAssign(q._id, e.target.value)}
                                        className="assign-select"
                                    >
                                        <option value="">Unassigned</option>
                                        {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
                                    </select>
                                </td>
                                <td>
                                    <span className={`status-badge status-${(q.status || 'UNASSIGNED').toLowerCase()}`}>
                                        {(q.status || 'UNASSIGNED').replace('_', ' ')}
                                    </span>
                                </td>
                                <td>
                                    <div className="confidence-cell">
                                        <div className="confidence-dot" style={{ backgroundColor: q.confidence > 0.8 ? '#10b981' : q.confidence > 0.5 ? '#f59e0b' : '#ef4444' }}></div>
                                        {(q.confidence * 100).toFixed(0)}%
                                    </div>
                                </td>
                                <td>
                                    <div className="row-actions">
                                        {q.status !== 'COMPLETED' && (
                                            <button onClick={() => handleStatus(q._id, 'COMPLETED')} className="btn-success">✓ Complete</button>
                                        )}
                                        <button onClick={() => { setEditingId(q._id); setEditValue(q.refinedAnswer || ''); }} className="btn-edit">✎ Edit</button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>
        </main>
    );
};

export default ProjectDetail;
