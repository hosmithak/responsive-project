import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import ContentLibrary from './pages/ContentLibrary';
import Chatbot from './pages/Chatbot';
import Projects from './pages/Projects';
import MyWork from './pages/MyWork';
import ProjectDashboard from './pages/ProjectDashboard';
import ProjectSections from './pages/ProjectSections';
import ProjectAnswering from './pages/ProjectAnswering';
import CreateProject from './pages/CreateProject';
import ProjectImport from './pages/ProjectImport';
import ProjectAiReview from './pages/ProjectAiReview';
import ProjectAbout from './pages/ProjectAbout';
import ProjectExport from './pages/ProjectExport';
import RfpAutomation from './pages/RfpAutomation';

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    {/* Public routes */}
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />

                    {/* Protected routes */}
                    <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                    <Route path="/content" element={<ProtectedRoute><ContentLibrary /></ProtectedRoute>} />
                    <Route path="/chat" element={<ProtectedRoute><Chatbot /></ProtectedRoute>} />
                    <Route path="/my-work" element={<ProtectedRoute><MyWork /></ProtectedRoute>} />
                    <Route path="/my-work/:id" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />
                    <Route path="/projects" element={<ProtectedRoute><Projects /></ProtectedRoute>} />
                    <Route path="/projects/create" element={<ProtectedRoute><CreateProject /></ProtectedRoute>} />
                    
                    {/* High-fidelity project views */}
                    <Route path="/projects/:id/dashboard" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />
                    <Route path="/projects/:id/sections" element={<ProtectedRoute><ProjectSections /></ProtectedRoute>} />
                    <Route path="/projects/:id/answering" element={<ProtectedRoute><ProjectAnswering /></ProtectedRoute>} />
                    <Route path="/projects/:id/import" element={<ProtectedRoute><ProjectImport /></ProtectedRoute>} />
                    <Route path="/projects/:id/ai-review" element={<ProtectedRoute><ProjectAiReview /></ProtectedRoute>} />
                    <Route path="/projects/:id/about" element={<ProtectedRoute><ProjectAbout /></ProtectedRoute>} />
                    <Route path="/projects/:id/export" element={<ProtectedRoute><ProjectExport /></ProtectedRoute>} />
                    <Route path="/projects/:id/team" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />
                    <Route path="/projects/:id/documents" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />
                    <Route path="/rfp" element={<ProtectedRoute><RfpAutomation /></ProtectedRoute>} />
                    
                    <Route path="/projects/:id" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />

                    {/* Default redirect */}
                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                    <Route path="*" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}

export default App;
