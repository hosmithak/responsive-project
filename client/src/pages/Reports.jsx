import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, FilePieChart, BarChart3, Users, Mail, Search, Activity, ClipboardList } from 'lucide-react';
import NavMenu from '../components/NavMenu';
import './Reports.css';

const Reports = () => {
    const navigate = useNavigate();
    const [isNavOpen, setIsNavOpen] = useState(false);

    const reportCards = [
        {
            title: "Executive Dashboard",
            description: "Visualize business data and KPIs for informed decision-making.",
            icon: <LayoutDashboard className="report-icon-inner" color="#76bc21" />,
            path: "/reports/executive"
        },
        {
            title: "Content Library Dashboard",
            description: "Track and analyze content library usage and performance effectively.",
            icon: <BarChart3 className="report-icon-inner" color="#76bc21" />,
            path: "/reports/library"
        },
        {
            title: "Application Usage Dashboard",
            description: "Monitor and optimize usage with data on the time spent in the app.",
            icon: <Activity className="report-icon-inner" color="#76bc21" />,
            path: "/reports/usage"
        },
        {
            title: "Content Review Status Dashboard",
            description: "Centralized view to monitor status of all ongoing reviews efficiently.",
            icon: <ClipboardList className="report-icon-inner" color="#76bc21" />,
            isNew: true,
            path: "/reports/reviews"
        },
        {
            title: "User Report",
            description: "Analyze user data to make informed business decisions quickly.",
            icon: <Users className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/users"
        },
        {
            title: "Open Task Report",
            description: "Centralized view of all open tasks for easy visibility.",
            icon: <FilePieChart className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/tasks"
        },
        {
            title: "Content Usage Report",
            description: "Understand content usage to optimize your content strategy effectively.",
            icon: <BarChart3 className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/content-usage"
        },
        {
            title: "Email Report",
            description: "A log of all emails sent in the last 30 days.",
            icon: <Mail className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/emails"
        },
        {
            title: "Content Search Terms Report",
            description: "Discover trending search terms and optimize your content strategy.",
            icon: <Search className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/search-terms"
        },
        {
            title: "User Login Activity Report",
            description: "Track and monitor user login activity for enhanced security.",
            icon: <Activity className="report-icon-inner" color="#1a73e8" />,
            path: "/reports/login-activity"
        }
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
                        <h1>Reports & Dashboard</h1>
                    </div>
                </div>
            </header>

            <main className="reports-main-grid">
                <section className="report-section">
                    <h2 className="section-label">Standard Dashboards & Reports</h2>
                    <div className="cards-grid">
                        {reportCards.map((card, idx) => (
                            <div key={idx} className="report-card" onClick={() => navigate(card.path)}>
                                <div className="report-card-icon-box">
                                    {card.icon}
                                </div>
                                <div className="report-card-content">
                                    <h3>
                                        {card.title}
                                        {card.isNew && <span className="new-badge">NEW</span>}
                                    </h3>
                                    <p>{card.description}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </main>
        </div>
    );
};

export default Reports;
