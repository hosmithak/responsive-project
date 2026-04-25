import { createContext, useContext, useState, useEffect } from 'react';
import API from '../api/axios';

const AuthContext = createContext(null);

// Dev-only auth bypass. Enable by setting VITE_AUTH_BYPASS=true in client/.env
// (must be paired with AUTH_BYPASS=true on the server). When enabled, the app
// auto-authenticates as a fake dev user and never redirects to /login.
const AUTH_BYPASS = String(import.meta.env.VITE_AUTH_BYPASS).toLowerCase() === 'true';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(
        AUTH_BYPASS ? 'dev-bypass-token' : localStorage.getItem('token') || null
    );
    const [loading, setLoading] = useState(true);

    // Load user from token on mount
    useEffect(() => {
        const fetchUser = async () => {
            if (AUTH_BYPASS) {
                try {
                    // Server with AUTH_BYPASS=true will return the dev user
                    // regardless of token, so this still works.
                    const { data } = await API.get('/auth/me');
                    setUser(data);
                } catch {
                    // Fallback: synthesize a local-only user so UI still works
                    setUser({
                        _id: 'dev-bypass',
                        email: 'dev@local.test',
                        role: 'ADMIN',
                    });
                }
                setLoading(false);
                return;
            }

            if (token) {
                try {
                    const { data } = await API.get('/auth/me');
                    setUser(data);
                } catch {
                    logout();
                }
            }
            setLoading(false);
        };
        fetchUser();
    }, [token]);

    const login = async (email, password) => {
        const { data } = await API.post('/auth/login', { email, password });
        localStorage.setItem('token', data.token);
        setToken(data.token);
        setUser(data.user);
        return data;
    };

    const register = async (email, password, role) => {
        const { data } = await API.post('/auth/register', { email, password, role });
        return data;
    };

    const logout = () => {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
