import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { askQuestion } from '../services/chatApi';
import './Chatbot.css';

const SOURCE_LABELS = { 'Q&A': '📚 Q&A Library', 'Document': '📄 Document', 'none': '❌ No Source', 'error': '⚠️ Error' };
const SOURCE_COLORS = { 'Q&A': '#76bc21', 'Document': '#3b82f6', 'none': '#9ca3af', 'error': '#ef4444' };

const Chatbot = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const bottomRef = useRef(null);
    const inputRef = useRef(null);

    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [parserType, setParserType] = useState('both');

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, loading]);

    const handleLogout = () => { logout(); navigate('/login'); };

    const handleSend = async (e) => {
        e.preventDefault();
        const q = input.trim();
        if (!q || loading) return;

        // Add user message
        const userMsg = { role: 'user', content: q, timestamp: new Date() };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setLoading(true);

        try {
            const result = await askQuestion(q, parserType);
            const botMsg = {
                role: 'assistant',
                content: result.answer,
                confidence: result.confidence,
                source: result.source,
                matchType: result.matchType,
                references: result.references || [],
                timestamp: new Date()
            };
            setMessages(prev => [...prev, botMsg]);
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: 'Sorry, I encountered an error. Please try again.',
                source: 'error',
                confidence: 0,
                timestamp: new Date()
            }]);
        } finally {
            setLoading(false);
            inputRef.current?.focus();
        }
    };

    const handleSuggestion = (text) => {
        setInput(text);
        inputRef.current?.focus();
    };

    const confidencePct = (c) => Math.round((c || 0) * 100);

    const suggestions = [
        "What is our data retention policy?",
        "How do we handle customer complaints?",
        "What security certifications do we have?"
    ];

    return (
        <div className="chat-wrapper">
            {/* Sidebar */}
            <aside className="chat-sidebar">
                <div className="sidebar-logo">⚡ Responsive</div>
                <nav className="sidebar-nav">
                    <a href="/dashboard" className="nav-item">🏠 Dashboard</a>
                    <a href="/my-work" className="nav-item">📁 My Work</a>
                    <a href="/content" className="nav-item">📚 Content Library</a>
                    <a href="/chat" className="nav-item active">🤖 AI Chatbot</a>
                    <a href="/analytics" className="nav-item">📊 Analytics</a>
                </nav>
                <div className="sidebar-footer">
                    <div className="user-info">
                        <div className="avatar">{user?.email?.[0]?.toUpperCase()}</div>
                        <div>
                            <p className="user-email">{user?.email}</p>
                            <span className="role-badge">{user?.role}</span>
                        </div>
                    </div>
                    <button className="logout-btn" onClick={handleLogout}>Sign Out</button>
                </div>
            </aside>

            {/* Chat Main */}
            <main className="chat-main">
                {/* Chat Header */}
                <header className="chat-header">
                    <div className="chat-header-left">
                        <div className="chat-header-icon">🤖</div>
                        <div>
                            <h1>AI Knowledge Assistant</h1>
                            <p>Ask anything — answers sourced from your Q&A Library and Documents</p>
                        </div>
                    </div>
                    <div className="chat-header-badge">
                        <span className="pulse-dot"></span>
                        AI-Powered
                    </div>
                </header>

                {/* Parser Type Toggle */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '8px 24px',
                    background: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0'
                }}>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', marginRight: 8, fontWeight: 600 }}>Retrieval Source:</span>
                    {[{v:'default',l:'🔧 Default'},{v:'docling',l:'🧬 Docling'},{v:'both',l:'🔄 Compare Both'}].map(opt => (
                        <button
                            key={opt.v}
                            onClick={() => setParserType(opt.v)}
                            style={{
                                padding: '4px 14px',
                                borderRadius: '16px',
                                border: parserType === opt.v ? '2px solid #76bc21' : '1px solid #d1d5db',
                                background: parserType === opt.v ? '#eef7e0' : '#fff',
                                color: parserType === opt.v ? '#3d6b0e' : '#475569',
                                fontSize: '0.78rem',
                                fontWeight: parserType === opt.v ? 700 : 500,
                                cursor: 'pointer',
                                transition: 'all 0.15s'
                            }}
                        >
                            {opt.l}
                        </button>
                    ))}
                </div>

                {/* Messages Area */}
                <div className="chat-messages">
                    {messages.length === 0 && !loading && (
                        <div className="chat-welcome">
                            <div className="welcome-icon">🧠</div>
                            <h2>What can I help you with?</h2>
                            <p>I search your Q&A Library first, then fall back to your uploaded documents for the best answer.</p>
                            <div className="chat-suggestions">
                                {suggestions.map((s, i) => (
                                    <button key={i} className="suggestion-chip" onClick={() => handleSuggestion(s)}>
                                        💡 {s}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((msg, idx) => (
                        <div key={idx} className={`chat-msg ${msg.role}`}>
                            <div className="msg-avatar">
                                {msg.role === 'user' ? user?.email?.[0]?.toUpperCase() : '🤖'}
                            </div>
                            <div className="msg-bubble">
                                <div className="msg-content">{msg.content}</div>
                                {msg.role === 'assistant' && msg.source && msg.source !== 'none' && msg.source !== 'error' && (
                                    <div className="msg-meta">
                                        <span
                                            className="msg-source"
                                            style={{ borderColor: SOURCE_COLORS[msg.source], color: SOURCE_COLORS[msg.source] }}
                                        >
                                            {SOURCE_LABELS[msg.source] || msg.source}
                                        </span>
                                        <span className="msg-confidence">
                                            <span className="confidence-bar-mini">
                                                <span
                                                    className="confidence-fill-mini"
                                                    style={{
                                                        width: `${confidencePct(msg.confidence)}%`,
                                                        background: SOURCE_COLORS[msg.source]
                                                    }}
                                                ></span>
                                            </span>
                                            {confidencePct(msg.confidence)}% confidence
                                        </span>
                                        {msg.references?.length > 0 && (
                                            <span className="msg-refs">
                                                📎 {msg.references.join(', ')}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {msg.role === 'assistant' && msg.source === 'none' && (
                                    <div className="msg-meta">
                                        <span className="msg-source" style={{ borderColor: '#9ca3af', color: '#9ca3af' }}>
                                            {SOURCE_LABELS['none']}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}

                    {loading && (
                        <div className="chat-msg assistant">
                            <div className="msg-avatar">🤖</div>
                            <div className="msg-bubble">
                                <div className="typing-indicator">
                                    <span></span><span></span><span></span>
                                </div>
                            </div>
                        </div>
                    )}

                    <div ref={bottomRef} />
                </div>

                {/* Input Area */}
                <div className="chat-input-area">
                    <form onSubmit={handleSend} className="chat-input-form">
                        <input
                            ref={inputRef}
                            type="text"
                            placeholder="Ask a question..."
                            value={input}
                            onChange={e => setInput(e.target.value)}
                            disabled={loading}
                            autoFocus
                        />
                        <button type="submit" disabled={loading || !input.trim()} className="chat-send-btn">
                            {loading ? '⏳' : '➤'}
                        </button>
                    </form>
                    <p className="chat-disclaimer">
                        Answers are generated from your Content Library and uploaded documents. Always verify critical information.
                    </p>
                </div>
            </main>
        </div>
    );
};

export default Chatbot;
