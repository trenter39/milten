import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './conf.js';
import { unauthorized, forbidden } from '../utils/httpResponses.js';

// Verify the JWT cookie and attach its payload to req.user
export function verifyToken(req, res, next) {
    const token = req.cookies.token;
    if (!token) return unauthorized(res, 'Unauthorized');
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (_) {
        return forbidden(res, 'Invalid or expired token');
    }
}

// Verify the JWT if present, but allow anonymous requests
export function verifyTokenOptional(req, res, next) {
    const token = req.cookies.token;
    if (!token) return next();
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
    } catch (_) {}
    next();
}

// Require an authenticated user with the admin role
export function verifyAdmin(req, res, next) {
    if (!req.user) {
        return unauthorized(res, 'Authentication required');
    }
    if (req.user.role !== 'admin') {
        return forbidden(res, 'Admin access required');
    }
    next();
}

// Require the authenticated user ID to match userID
export function verifyUserResource(req, res, next) {
    if (String(req.user.id) !== String(req.params.userID)) {
        return forbidden(res, 'You can only access your own user data');
    }

    return next();
}

export default verifyToken;
