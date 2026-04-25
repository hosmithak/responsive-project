import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { createProject } from '../services/projectApi';
import './CreateProject.css';

const TIME_OPTIONS = [
    '12:00 am', '12:30 am', '01:00 am', '01:30 am', '02:00 am', '02:30 am',
    '03:00 am', '03:30 am', '04:00 am', '04:30 am', '05:00 am', '05:30 am',
    '06:00 am', '06:30 am', '07:00 am', '07:30 am', '08:00 am', '08:30 am',
    '09:00 am', '09:30 am', '10:00 am', '10:30 am', '11:00 am', '11:30 am',
    '12:00 pm', '12:30 pm', '01:00 pm', '01:30 pm', '02:00 pm', '02:30 pm',
    '03:00 pm', '03:30 pm', '04:00 pm', '04:30 pm', '05:00 pm', '05:30 pm',
    '06:00 pm', '06:30 pm', '07:00 pm', '07:30 pm', '08:00 pm', '08:30 pm',
    '09:00 pm', '09:30 pm', '10:00 pm', '10:30 pm', '11:00 pm', '11:30 pm'
];

const TIMEZONE_OPTIONS = [
    '(UTC-12:00) International Date Line West',
    '(UTC-11:00) Coordinated Universal Time-11',
    '(UTC-10:00) Hawaii',
    '(UTC-09:00) Alaska',
    '(UTC-08:00) Pacific Time (US & Canada)',
    '(UTC-07:00) Mountain Time (US & Canada)',
    '(UTC-06:00) Central Time (US & Canada)',
    '(UTC-05:00) Eastern Time (US & Canada)',
    '(UTC-04:00) Atlantic Time (Canada)',
    '(UTC-03:00) Buenos Aires, Georgetown',
    '(UTC+00:00) Dublin, Edinburgh, Lisbon, London',
    '(UTC+01:00) Amsterdam, Berlin, Rome, Paris',
    '(UTC+02:00) Cairo, Helsinki, Kyiv',
    '(UTC+03:00) Moscow, St. Petersburg',
    '(UTC+04:00) Abu Dhabi, Muscat',
    '(UTC+05:00) Islamabad, Karachi',
    '(UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi',
    '(UTC+06:00) Astana, Dhaka',
    '(UTC+07:00) Bangkok, Hanoi, Jakarta',
    '(UTC+08:00) Beijing, Hong Kong, Singapore',
    '(UTC+09:00) Osaka, Sapporo, Tokyo',
    '(UTC+10:00) Canberra, Melbourne, Sydney',
    '(UTC+12:00) Auckland, Wellington'
];

const STAGE_OPTIONS = ['Opportunity', 'Draft', 'Review', 'Submitted', 'Won', 'Lost', 'No Result', 'Completed'];

const CreateProject = () => {
    const navigate = useNavigate();
    const { user } = useAuth();

    const [form, setForm] = useState({
        name: '',
        type: 'RFP',
        dueDate: '',
        dueTime: '06:00 pm',
        timezone: '(UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi',
        description: '',
        stage: 'Opportunity',
        category: '',
        value: '',
        primaryContacts: '',
        clientName: '',
        clientAddress1: '',
        clientAddress2: '',
        clientPhone: '',
        clientEmail: ''
    });

    const [basicOpen, setBasicOpen] = useState(true);
    const [clientOpen, setClientOpen] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const update = (field, val) => setForm(prev => ({ ...prev, [field]: val }));

    const mandatoryMissing = [
        !form.name && 'Project Name',
        !form.primaryContacts && 'Project Primary Contact(s)'
    ].filter(Boolean);

    const canCreate = form.name.trim().length > 0;

    const handleCreate = async () => {
        if (!canCreate) return;
        setLoading(true);
        setError('');
        try {
            const payload = {
                ...form,
                value: form.value ? parseFloat(form.value) : 0
            };
            const project = await createProject(payload);
            // Navigate to sections page with "just created" flag
            navigate(`/projects/${project._id}/sections?created=true`);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to create project');
            setLoading(false);
        }
    };

    return (
        <div className="create-project-page">
            {/* Sidebar */}
            <aside className="cp-sidebar">
                <div className="cp-sidebar-logo">
                    <svg viewBox="0 0 32 32" fill="none">
                        <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                        <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                        <path d="M2 16L16 24L30 16" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
                    </svg>
                </div>
                {['📄', '📁', '📊', '💬', '👥', '📋', '🔄', '⚙️'].map((icon, i) => (
                    <div key={i} className={`cp-sidebar-icon ${i === 1 ? 'active' : ''}`}>{icon}</div>
                ))}
            </aside>

            {/* Main */}
            <div className="cp-main">
                {/* Header */}
                <header className="cp-header">
                    <div className="cp-header-left">
                        <div className="cp-header-logo">
                            <svg viewBox="0 0 32 32" fill="none" width="28" height="28">
                                <path d="M16 2L2 10L16 18L30 10L16 2Z" fill="#76bc21" />
                                <path d="M2 22L16 30L30 22" stroke="#76bc21" strokeWidth="2.5" strokeLinecap="round" />
                            </svg>
                        </div>
                        <div className="cp-header-breadcrumb">
                            <span className="cp-breadcrumb-link" onClick={() => navigate('/projects')}>Projects</span>
                            <h1 className="cp-header-title">New Project</h1>
                        </div>
                    </div>
                    <div className="cp-header-right">
                        <button className="cp-btn-cancel" onClick={() => navigate('/projects')}>Cancel</button>
                        <button
                            className={`cp-btn-create ${canCreate ? 'enabled' : ''}`}
                            onClick={handleCreate}
                            disabled={!canCreate || loading}
                        >
                            {loading ? 'Creating...' : 'Create'}
                        </button>
                        <div className="cp-header-badge">
                            <span className="cp-badge-ask">✦ Ask</span>
                            <span className="cp-badge-count">99+</span>
                        </div>
                        <span className="cp-header-icon">❓</span>
                        <div className="cp-header-avatar">{user?.email?.substring(0, 2).toUpperCase() || 'AS'}</div>
                    </div>
                </header>

                {/* Left nav tabs */}
                <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                    <nav style={{
                        width: 180, background: '#fff', borderRight: '1px solid #e5e7eb',
                        padding: '20px 0', display: 'flex', flexDirection: 'column', gap: 2
                    }}>
                        <div
                            onClick={() => { setBasicOpen(true); setClientOpen(false); }}
                            style={{
                                padding: '10px 20px', fontSize: '0.88rem', fontWeight: 600,
                                color: basicOpen && !clientOpen ? '#1e293b' : '#6b7280',
                                background: basicOpen && !clientOpen ? '#f3f4f6' : 'transparent',
                                borderLeft: basicOpen && !clientOpen ? '3px solid #76bc21' : '3px solid transparent',
                                cursor: 'pointer'
                            }}
                        >
                            Basic Details
                        </div>
                        <div
                            onClick={() => { setBasicOpen(true); setClientOpen(true); }}
                            style={{
                                padding: '10px 20px', fontSize: '0.88rem', fontWeight: 600,
                                color: clientOpen ? '#1e293b' : '#6b7280',
                                background: clientOpen ? '#f3f4f6' : 'transparent',
                                borderLeft: clientOpen ? '3px solid #76bc21' : '3px solid transparent',
                                cursor: 'pointer'
                            }}
                        >
                            Client Details
                        </div>
                    </nav>

                    {/* Form body */}
                    <div className="cp-body">
                        <div className="cp-form-container">
                            {error && (
                                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '10px 16px', marginBottom: 16, color: '#dc2626', fontSize: '0.85rem' }}>
                                    {error}
                                </div>
                            )}

                            {/* Top row: Name + Type */}
                            <div className="cp-top-row">
                                <div className="cp-field-group">
                                    <label className="cp-field-label">
                                        Project Name <span className="required">*</span>
                                    </label>
                                    <input
                                        id="project-name"
                                        type="text"
                                        className="cp-field-input"
                                        placeholder="Project Name (Required)"
                                        value={form.name}
                                        onChange={e => update('name', e.target.value)}
                                        autoFocus
                                    />
                                </div>
                                <div className="cp-field-group">
                                    <label className="cp-field-label">
                                        Project Type <span className="required">*</span>
                                    </label>
                                    <div className="cp-type-select-wrapper">
                                        <span className="cp-type-dot" style={{
                                            background: form.type === 'RFP' ? '#3b82f6' : form.type === 'RFI' ? '#8b5cf6' : '#f59e0b'
                                        }}></span>
                                        <select
                                            id="project-type"
                                            className="cp-field-select"
                                            value={form.type}
                                            onChange={e => update('type', e.target.value)}
                                        >
                                            <option value="RFP">RFP</option>
                                            <option value="RFI">RFI</option>
                                            <option value="RFQ">RFQ</option>
                                            <option value="Other">Other</option>
                                        </select>
                                        <span className="cp-type-badge">Q&A</span>
                                    </div>
                                </div>
                            </div>

                            {/* Basic Details Section */}
                            <div className="cp-section">
                                <div className="cp-section-header" onClick={() => setBasicOpen(!basicOpen)}>
                                    <span className="cp-section-title">Basic Details</span>
                                    <span className={`cp-section-chevron ${basicOpen ? 'open' : ''}`}>▾</span>
                                </div>
                                <div className={`cp-section-body ${!basicOpen ? 'collapsed' : ''}`}>
                                    {/* Due Date */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">
                                            Project Due Date <span className="required">*</span>
                                        </div>
                                        <div className="cp-form-row-content">
                                            <div className="cp-date-time-row">
                                                <input
                                                    id="project-due-date"
                                                    type="date"
                                                    className="cp-date-input"
                                                    value={form.dueDate}
                                                    onChange={e => update('dueDate', e.target.value)}
                                                />
                                                <select
                                                    id="project-due-time"
                                                    className="cp-time-select"
                                                    value={form.dueTime}
                                                    onChange={e => update('dueTime', e.target.value)}
                                                >
                                                    {TIME_OPTIONS.map(t => (
                                                        <option key={t} value={t}>{t}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <select
                                                id="project-timezone"
                                                className="cp-field-select"
                                                value={form.timezone}
                                                onChange={e => update('timezone', e.target.value)}
                                            >
                                                {TIMEZONE_OPTIONS.map(tz => (
                                                    <option key={tz} value={tz}>{tz}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {/* Description */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Description</div>
                                        <div className="cp-form-row-content">
                                            <textarea
                                                id="project-description"
                                                className="cp-textarea"
                                                placeholder="Description"
                                                value={form.description}
                                                onChange={e => update('description', e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    {/* Project Stage */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">
                                            Project Stage <span className="required">*</span>
                                        </div>
                                        <div className="cp-form-row-content">
                                            <div className="cp-stage-select-wrapper">
                                                <span className="cp-stage-dot"></span>
                                                <select
                                                    id="project-stage"
                                                    className="cp-field-select"
                                                    value={form.stage}
                                                    onChange={e => update('stage', e.target.value)}
                                                >
                                                    {STAGE_OPTIONS.map(s => (
                                                        <option key={s} value={s}>{s}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Category */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Category</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="project-category"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Category"
                                                value={form.category}
                                                onChange={e => update('category', e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    {/* Project Values */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Project Values</div>
                                        <div className="cp-form-row-content">
                                            <div className="cp-value-wrapper">
                                                <span className="cp-value-prefix">$</span>
                                                <input
                                                    id="project-value"
                                                    type="text"
                                                    className="cp-field-input"
                                                    placeholder="Project Values"
                                                    value={form.value}
                                                    onChange={e => update('value', e.target.value)}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Primary Contacts */}
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">
                                            Project Primary Contact(s) <span className="required">*</span>
                                        </div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="project-primary-contacts"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Project Primary Contact(s)"
                                                value={form.primaryContacts}
                                                onChange={e => update('primaryContacts', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Client Details Section */}
                            <div className="cp-section">
                                <div className="cp-section-header" onClick={() => setClientOpen(!clientOpen)}>
                                    <span className="cp-section-title">Client Details</span>
                                    <span className={`cp-section-chevron ${clientOpen ? 'open' : ''}`}>▾</span>
                                </div>
                                <div className={`cp-section-body ${!clientOpen ? 'collapsed' : ''}`}>
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Client Name</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="client-name"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Client Name"
                                                value={form.clientName}
                                                onChange={e => update('clientName', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Client Address 1</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="client-address1"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Client Address 1"
                                                value={form.clientAddress1}
                                                onChange={e => update('clientAddress1', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Client Address 2</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="client-address2"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Client Address 2"
                                                value={form.clientAddress2}
                                                onChange={e => update('clientAddress2', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Client Phone</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="client-phone"
                                                type="text"
                                                className="cp-field-input"
                                                placeholder="Client Phone"
                                                value={form.clientPhone}
                                                onChange={e => update('clientPhone', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <div className="cp-form-row">
                                        <div className="cp-form-row-label">Client Email</div>
                                        <div className="cp-form-row-content">
                                            <input
                                                id="client-email"
                                                type="email"
                                                className="cp-field-input"
                                                placeholder="Client Email"
                                                value={form.clientEmail}
                                                onChange={e => update('clientEmail', e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Bottom spacer for fixed bar */}
                            <div style={{ height: 60 }}></div>
                        </div>
                    </div>
                </div>

                {/* Bottom bar */}
                <div className="cp-bottom-bar">
                    <span className="cp-mandatory-count">{mandatoryMissing.length}</span>
                    <span className="cp-mandatory-badge">mandatory fields to be filled</span>
                    <button className="cp-mandatory-toggle">⊞</button>
                    <button className="cp-mandatory-toggle">▾</button>
                </div>
            </div>

            {/* Right-side avatar panel */}
            <div className="cp-avatars-panel">
                <div className="cp-avatar-item">
                    <div className="cp-avatar-circle purple">HD</div>
                    <span className="cp-avatar-name">Harsh Diwase</span>
                </div>
                <div className="cp-avatar-item">
                    <div className="cp-avatar-circle green">AS</div>
                    <span className="cp-avatar-name">Ashish Kumar Singh</span>
                </div>
            </div>

            {/* Loading overlay */}
            {loading && (
                <div className="cp-loading-overlay">
                    <div className="cp-spinner"></div>
                </div>
            )}
        </div>
    );
};

export default CreateProject;
