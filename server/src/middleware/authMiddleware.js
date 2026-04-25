const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Dev-only auth bypass. Enable by setting AUTH_BYPASS=true in server/.env
// When enabled, every request is auto-authenticated as a default admin user
// (created on first use) so you don't have to log in during development.
const AUTH_BYPASS = String(process.env.AUTH_BYPASS).toLowerCase() === 'true';
const BYPASS_EMAIL = process.env.AUTH_BYPASS_EMAIL || 'dev@local.test';
const BYPASS_ROLE = process.env.AUTH_BYPASS_ROLE || 'ADMIN';

let cachedBypassUser = null;
const getBypassUser = async () => {
    if (cachedBypassUser) return cachedBypassUser;
    let user = await User.findOne({ email: BYPASS_EMAIL });
    if (!user) {
        user = await User.create({
            email: BYPASS_EMAIL,
            password: 'devbypasspassword',
            role: BYPASS_ROLE,
        });
    }
    cachedBypassUser = user;
    return user;
};

const protect = async (req, res, next) => {
    if (AUTH_BYPASS) {
        try {
            const user = await getBypassUser();
            req.user = { id: user._id.toString(), role: user.role };
            return next();
        } catch (e) {
            console.error('Auth bypass failed:', e);
            return res.status(500).json({ message: 'Auth bypass error' });
        }
    }

    const authHeader = req.headers.authorization;

    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
    } else if (req.query.token) {
        token = req.query.token;
    }

    if (!token) {
        return res.status(401).json({ message: 'Not authorized, no token' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = { id: decoded.id, role: decoded.role };
        next();
    } catch (error) {
        return res.status(401).json({ message: 'Not authorized, token invalid or expired' });
    }
};

const adminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'ADMIN') {
        return next();
    }
    return res.status(403).json({ message: 'Access denied: Admins only' });
};

module.exports = { protect, adminOnly };
