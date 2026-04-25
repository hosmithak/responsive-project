import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import ProjectLayout from '../components/ProjectLayout';
import { getProjectDetail, updateProject } from '../services/projectApi';
import './ProjectAbout.css';

const STAGE_OPTIONS = ['Opportunity', 'Draft', 'Review', 'Submitted', 'Won', 'Lost', 'No Result', 'Completed'];

const ProjectAbout = () => {
    const { id } = useParams();
    const [project, setProject] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [form, setForm] = useState({
        dueDate: '',
        description: '',
        category: '',
        value: '',
        primaryContacts: '',
        clientName: '',
        clientAddress1: '',
        clientAddress2: '',
        clientPhone: '',
        clientEmail: '',
        stage: 'Opportunity',
        comments: ''
    });

    const [sections, setSections] = useState({
        basic: true,
        client: true,
        stage: true
    });

    useEffect(() => {
        fetchProject();
    }, [id]);

    const fetchProject = async () => {
        try {
            setLoading(true);
            const data = await getProjectDetail(id);
            const p = data.project;
            setProject(p);
            setForm({
                dueDate: p.dueDate ? new Date(p.dueDate).toISOString().split('T')[0] : '',
                description: p.description || '',
                category: p.category || '',
                value: p.value || '',
                primaryContacts: p.primaryContacts || '',
                clientName: p.clientName || '',
                clientAddress1: p.clientAddress1 || '',
                clientAddress2: p.clientAddress2 || '',
                clientPhone: p.clientPhone || '',
                clientEmail: p.clientEmail || '',
                stage: p.stage || 'Opportunity',
                comments: p.comments || ''
            });
        } catch (err) {
            console.error('Fetch error:', err);
            setError('Failed to load project details');
        } finally {
            setLoading(false);
        }
    };

    const update = (field, val) => setForm(prev => ({ ...prev, [field]: val }));

    const handleSave = async () => {
        setSaving(true);
        setError('');
        setSuccess('');
        try {
            const payload = {
                ...form,
                value: form.value ? parseFloat(form.value) : 0
            };
            await updateProject(id, payload);
            setSuccess('Project updated successfully');
            setTimeout(() => setSuccess(''), 3000);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to update project');
        } finally {
            setSaving(false);
        }
    };

    const toggleSection = (s) => setSections(prev => ({ ...prev, [s]: !prev[s] }));

    if (loading) return <ProjectLayout project={null}><div>Loading...</div></ProjectLayout>;

    return (
        <ProjectLayout project={project}>
            <div className="about-page">
                <header className="about-header">
                    <div className="header-info">
                        <h2>About</h2>
                    </div>
                    <div className="header-actions">
                        <button className="btn-cancel" onClick={() => fetchProject()}>Cancel</button>
                        <button className="btn-save" onClick={handleSave} disabled={saving}>
                            {saving ? 'Saving...' : 'Save'}
                        </button>
                    </div>
                </header>

                <div className="about-content">
                    {error && <div className="alert error">{error}</div>}
                    {success && <div className="alert success">{success}</div>}

                    {/* Basic Details */}
                    <div className="about-section">
                        <div className="section-header" onClick={() => toggleSection('basic')}>
                            <span>Basic Details</span>
                            <span className={`chevron ${sections.basic ? 'open' : ''}`}>▾</span>
                        </div>
                        {sections.basic && (
                            <div className="section-body">
                                <div className="field-row">
                                    <label>Project Due Date <span className="req">*</span></label>
                                    <div className="field-content">
                                        <input 
                                            type="date" 
                                            value={form.dueDate} 
                                            onChange={e => update('dueDate', e.target.value)} 
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Description</label>
                                    <div className="field-content">
                                        <textarea 
                                            placeholder="Description"
                                            value={form.description}
                                            onChange={e => update('description', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Category</label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Category"
                                            value={form.category}
                                            onChange={e => update('category', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Project Values</label>
                                    <div className="field-content">
                                        <div className="value-input">
                                            <span>$</span>
                                            <input 
                                                type="number" 
                                                value={form.value}
                                                onChange={e => update('value', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Project Primary Contact(s) <span className="req">*</span></label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Project Primary Contact(s)"
                                            value={form.primaryContacts}
                                            onChange={e => update('primaryContacts', e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Client Details */}
                    <div className="about-section">
                        <div className="section-header" onClick={() => toggleSection('client')}>
                            <span>Client Details</span>
                            <span className={`chevron ${sections.client ? 'open' : ''}`}>▾</span>
                        </div>
                        {sections.client && (
                            <div className="section-body">
                                <div className="field-row">
                                    <label>Client Name</label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Client Name"
                                            value={form.clientName}
                                            onChange={e => update('clientName', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Client Address 1</label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Client Address 1"
                                            value={form.clientAddress1}
                                            onChange={e => update('clientAddress1', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Client Address 2</label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Client Address 2"
                                            value={form.clientAddress2}
                                            onChange={e => update('clientAddress2', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Client Phone</label>
                                    <div className="field-content">
                                        <input 
                                            type="text" 
                                            placeholder="Client Phone"
                                            value={form.clientPhone}
                                            onChange={e => update('clientPhone', e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Client Email</label>
                                    <div className="field-content">
                                        <input 
                                            type="email" 
                                            placeholder="Client Email"
                                            value={form.clientEmail}
                                            onChange={e => update('clientEmail', e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Stage Details */}
                    <div className="about-section">
                        <div className="section-header" onClick={() => toggleSection('stage')}>
                            <span>Stage Details</span>
                            <span className={`chevron ${sections.stage ? 'open' : ''}`}>▾</span>
                        </div>
                        {sections.stage && (
                            <div className="section-body">
                                <div className="field-row">
                                    <label>Project Stage <span className="req">*</span></label>
                                    <div className="field-content">
                                        <select 
                                            value={form.stage}
                                            onChange={e => update('stage', e.target.value)}
                                        >
                                            {STAGE_OPTIONS.map(s => (
                                                <option key={s} value={s}>{s}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div className="field-row">
                                    <label>Comments</label>
                                    <div className="field-content">
                                        <textarea 
                                            placeholder="Comments"
                                            value={form.comments}
                                            onChange={e => update('comments', e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </ProjectLayout>
    );
};

export default ProjectAbout;
