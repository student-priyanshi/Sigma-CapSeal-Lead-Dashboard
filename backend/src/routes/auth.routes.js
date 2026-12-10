import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticateToken, signToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { isAdmin } from '../utils/access.js';
import { requireFields, validateEmailOptional } from '../utils/validators.js';

const router = express.Router();

const PUBLIC_USER_FIELDS =
  'id, full_name, email, role, is_demo, can_manage_leads, is_active';

/**
 * PUBLIC registration.
 * SECURITY: the role is ALWAYS 'sales'. Any "role" / "can_manage_leads" sent by the browser is ignored,
 * so nobody can make themselves Admin. Only an Admin can create Admin accounts (POST /api/users)
 * or change roles (PUT /api/users/:id).
 */
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    if (!env.allowPublicRegistration) {
      throw new AppError('Public registration is disabled. Please ask your Admin to create your account.', 403);
    }

    requireFields(req.body, ['full_name', 'email', 'password']);
    const fullName = String(req.body.full_name).trim();
    const email = validateEmailOptional(req.body.email).toLowerCase();
    const password = String(req.body.password);

    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400);
    }

    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
    if (existing.rowCount > 0) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await query(
      `INSERT INTO users (full_name, email, password_hash, role, can_manage_leads, is_demo)
       VALUES ($1, $2, $3, 'sales', FALSE, FALSE)
       RETURNING ${PUBLIC_USER_FIELDS}, created_at`,
      [fullName, email, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    res.status(201).json({ token, user });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['email', 'password']);
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);

    const result = await query(
      `SELECT ${PUBLIC_USER_FIELDS}, password_hash FROM users WHERE LOWER(email) = $1`,
      [email]
    );

    if (result.rowCount === 0) {
      throw new AppError('Invalid email or password.', 401);
    }

    const userRow = result.rows[0];
    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (userRow.is_active === false) {
      throw new AppError('This account has been deactivated. Contact your Admin.', 401);
    }

    const user = {
      id: userRow.id,
      full_name: userRow.full_name,
      email: userRow.email,
      role: userRow.role,
      is_demo: userRow.is_demo,
      can_manage_leads: userRow.can_manage_leads,
      is_active: userRow.is_active,
    };
    const token = signToken(user);
    res.json({ token, user });
  })
);

router.get(
  '/me',
  authenticateToken,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

// Admin: every account. Salesperson: only their own account (never the list of colleagues).
router.get(
  '/users',
  authenticateToken,
  asyncHandler(async (req, res) => {
    if (!isAdmin(req.user)) {
      return res.json({ users: [req.user] });
    }
    const result = await query(
      `SELECT ${PUBLIC_USER_FIELDS} FROM users ORDER BY full_name ASC`
    );
    return res.json({ users: result.rows });
  })
);

export default router;