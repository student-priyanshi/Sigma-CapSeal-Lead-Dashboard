import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { authenticateToken, signToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { requireFields, validateEmailOptional } from '../utils/validators.js';

const router = express.Router();

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['full_name', 'email', 'password']);
    const fullName = String(req.body.full_name).trim();
    const email = validateEmailOptional(req.body.email).toLowerCase();
    const password = String(req.body.password);
    const role = ['admin', 'manager', 'sales'].includes(req.body.role)
      ? req.body.role
      : 'sales';

    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400);
    }

    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
    if (existing.rowCount > 0) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await query(
      `INSERT INTO users (full_name, email, password_hash, role, is_demo)
       VALUES ($1, $2, $3, $4, FALSE)
       RETURNING id, full_name, email, role, is_demo, created_at`,
      [fullName, email, passwordHash, role]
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
      'SELECT id, full_name, email, password_hash, role, is_demo FROM users WHERE LOWER(email) = $1',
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

    const user = {
      id: userRow.id,
      full_name: userRow.full_name,
      email: userRow.email,
      role: userRow.role,
      is_demo: userRow.is_demo,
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

router.get(
  '/users',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const result = await query(
      'SELECT id, full_name, email, role, is_demo FROM users ORDER BY full_name ASC'
    );
    res.json({ users: result.rows });
  })
);

export default router;
