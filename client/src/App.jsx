import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import ContentLibrary from './pages/ContentLibrary';
import SemanticSearch from './pages/SemanticSearch';
import RFPAutomation from './pages/RFPAutomation';
import Projects from './pages/Projects';
import MyWork from './pages/MyWork';
import ProjectDetail from './pages/ProjectDetail';

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    {/* Public routes */}
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />

                    {/* Protected routes */}
                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/content"
                        element={
                            <ProtectedRoute>
                                <ContentLibrary />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/search"
                        element={
                            <ProtectedRoute>
                                <SemanticSearch />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/rfp"
                        element={
                            <ProtectedRoute>
                                <RFPAutomation />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/my-work"
                        element={
                            <ProtectedRoute>
                                <MyWork />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/my-work/:id"
                        element={
                            <ProtectedRoute>
                                <ProjectDetail />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/projects"
                        element={
                            <ProtectedRoute>
                                <Projects />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/projects/:id"
                        element={
                            <ProtectedRoute>
                                <ProjectDetail />
                            </ProtectedRoute>
                        }
                    />

                    {/* Default redirect */}
                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                    <Route path="*" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}

export default App;
