import { useState } from 'react';
import { Search, Filter, Download, ChevronDown } from 'lucide-react';
import NavMenu from '../components/NavMenu';
import './Reports.css';

const SearchTermsReport = () => {
    const [isNavOpen, setIsNavOpen] = useState(false);

    const mockData = [
        { term: 'minimum system requirements', type: 'Keywords', hits: '1, systems, require...', count: 2800, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '12:48', action: 'Copy' },
        { term: 'list any third-party technology comp...', type: 'Keywords', hits: 'ch, servers, application, ap...', count: 3323, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '12:48', action: 'No Action' },
        { term: 'third-party products in use', type: 'Keywords', hits: 'duct, parties, party, produ...', count: 1027, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '12:27', action: 'Copy' },
        { term: 'third-party risk management', type: 'Keywords', hits: 'ent, parties, risk, managing', count: 2682, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '11:25', action: 'Copy' },
        { term: 'vendor viability', type: 'Keywords', hits: 'vendor, viability', count: 693, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '11:24', action: 'No Action' },
        { term: 'resilience', type: 'Keywords', hits: 'resiliency, resilience', count: 29, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '11:21', action: 'Copy' },
        { term: 'availability zones', type: 'Keywords', hits: 'availability, zones, unavaila', count: 1167, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '11:20', action: 'Copy' },
        { term: 'mongodb', type: 'Keywords', hits: 'mongodb', count: 64, library: 'Content Library', seenIn: 'Q&A pairs', date: '2026-02-18', time: '11:15', action: 'No Action' },
    ];

    return (
        <div className="reports-page-wrapper">
            <NavMenu isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} />

            <header className="reports-header">
                <div className="header-left">
                    <button className="menu-trigger" onClick={() => setIsNavOpen(true)}>⠿</button>
                    <div className="breadcrumb-nav">
                        <span className="bc-item">Reports</span>
                    </div>
                </div>
                <div className="header-title-row">
                    <span className="reports-icon-lg">📊</span>
                    <div className="title-group">
                        <span className="sub-header">Reports</span>
                        <h1>Content Search Terms Report</h1>
                    </div>
                    <div className="header-actions-right" style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
                        <button className="header-action-btn primary" style={{ backgroundColor: '#76bc21', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px' }}><Download size={14} /> Export</button>
                        <button className="header-action-btn secondary" style={{ border: '1px solid #ddd', padding: '6px 12px', borderRadius: '4px' }}><Filter size={14} /> Filter</button>
                    </div>
                </div>
            </header>

            <main className="report-table-content" style={{ padding: '2rem' }}>
                <div className="table-top-meta" style={{ marginBottom: '1rem', fontSize: '0.85rem', fontWeight: 600 }}>
                    Total Results: 33
                </div>
                <table className="report-data-table" style={{ width: '100%', borderCollapse: 'collapse', background: 'white', border: '1px solid #eee' }}>
                    <thead style={{ background: '#f9fafb' }}>
                        <tr>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Search Terms <ChevronDown size={12} /></th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Search Type</th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Keyword Hits</th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Content Count</th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Searched In</th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Search Date</th>
                            <th style={{ padding: '12px', textAlign: 'left', fontSize: '0.75rem', color: '#666', borderBottom: '1px solid #eee' }}>Action Performed</th>
                        </tr>
                    </thead>
                    <tbody>
                        {mockData.map((row, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #f1f3f5' }}>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#1e293b' }}>{row.term}</td>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#4b5563' }}>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Search size={12} color="#007bff" /> {row.type}</span>
                                </td>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#64748b' }}>{row.hits}</td>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#1e293b' }}>{row.count}</td>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#64748b' }}>{row.seenIn}</td>
                                <td style={{ padding: '12px', fontSize: '0.85rem', color: '#64748b' }}>{row.date} <span style={{ color: '#9ca3af' }}>{row.time}</span></td>
                                <td style={{ padding: '12px', fontSize: '0.85rem' }}>
                                    <span style={{ color: row.action === 'Copy' ? '#007bff' : '#6b7280', cursor: 'pointer', fontWeight: 500 }}>{row.action}</span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </main>
        </div>
    );
};

export default SearchTermsReport;
