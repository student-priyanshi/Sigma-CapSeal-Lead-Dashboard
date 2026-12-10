import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Authentication token is required.' });
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const result = await query(
      'SELECT id, full_name, email, role, is_demo, can_manage_leads, is_active FROM users WHERE id = $1',
      [decoded.id]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'User account no longer exists.' });
    }

    if (result.rows[0].is_active === false) {
      return res.status(401).json({ error: 'This account has been deactivated. Contact your Admin.' });
    }

    req.user = result.rows[0];
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

/**
 * Role / permission guards. They use req.user, which authenticateToken loaded from the
 * DATABASE (not from the token payload), so a changed role takes effect immediately.
 */
export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

export function requireLeadManagement(req, res, next) {
  if (req.user?.role === 'admin' || req.user?.can_manage_leads) {
    return next();
  }
  return res.status(403).json({
    error: 'You are not authorized to do this. Please contact your Admin.',
  });
}