import express from 'express';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  USER_ROLES,
  parsePositiveInt,
  requireFields,
  validateEmailOptional,
  validateEnum,
} from '../utils/validators.js';

/**
 * ADMIN-ONLY user management.
 * This is the ONLY place where Admin accounts can be created and roles can be changed.
 */
const router = express.Router();
router.use(authenticateToken, requireAdmin);

const USER_FIELDS =
  'id, full_name, email, role, can_manage_leads, is_active, is_demo, created_at';

async function countActiveAdmins(runQuery, excludingId = null) {
  const params = [];
  let extra = '';
  if (excludingId !== null) {
    params.push(excludingId);
    extra = 'AND id <> $1';
  }
  const res = await runQuery(
    `SELECT COUNT(*)::int AS total FROM users WHERE role = 'admin' AND is_active = TRUE ${extra}`,
    params
  );
  return res.rows[0].total;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [usersRes, leadsRes] = await Promise.all([
      query(`SELECT ${USER_FIELDS} FROM users ORDER BY full_name ASC`),
      query('SELECT assigned_owner_id FROM leads WHERE assigned_owner_id IS NOT NULL'),
    ]);

    const leadCount = new Map();
    for (const l of leadsRes.rows) {
      leadCount.set(l.assigned_owner_id, (leadCount.get(l.assigned_owner_id) || 0) + 1);
    }

    res.json({
      users: usersRes.rows.map((u) => ({ ...u, assigned_leads: leadCount.get(u.id) || 0 })),
    });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['full_name', 'email', 'password']);
    const fullName = String(req.body.full_name).trim();
    const email = validateEmailOptional(req.body.email).toLowerCase();
    const password = String(req.body.password);
    const role = req.body.role || 'sales';
    validateEnum(role, USER_ROLES, 'role');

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
       VALUES ($1, $2, $3, $4, $5, FALSE)
       RETURNING ${USER_FIELDS}`,
      [fullName, email, passwordHash, role, Boolean(req.body.can_manage_leads)]
    );

    res.status(201).json({ user: { ...result.rows[0], assigned_leads: 0 } });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'user id');
    const existing = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [id]);
    if (existing.rowCount === 0) {
      throw new AppError('User not found.', 404);
    }
    const cur = existing.rows[0];

    const role = req.body.role !== undefined ? req.body.role : cur.role;
    validateEnum(role, USER_ROLES, 'role');
    const isActive =
      req.body.is_active !== undefined ? Boolean(req.body.is_active) : cur.is_active;

    const isSelf = id === req.user.id;
    if (isSelf && (role !== 'admin' || !isActive)) {
      throw new AppError('You cannot remove your own Admin access or deactivate your own account.', 400);
    }
    if (cur.role === 'admin' && (role !== 'admin' || !isActive)) {
      if ((await countActiveAdmins(query, id)) === 0) {
        throw new AppError('At least one active Admin account must remain.', 400);
      }
    }

    const fullName =
      req.body.full_name !== undefined ? String(req.body.full_name).trim() : cur.full_name;
    if (!fullName) {
      throw new AppError('Full name cannot be empty.', 400);
    }

    let email = cur.email;
    if (req.body.email !== undefined) {
      email = validateEmailOptional(req.body.email).toLowerCase();
      if (!email) throw new AppError('Email cannot be empty.', 400);
      const dup = await query('SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2', [
        email,
        id,
      ]);
      if (dup.rowCount > 0) {
        throw new AppError('Another account already uses this email.', 409);
      }
    }

    const canManageLeads =
      req.body.can_manage_leads !== undefined
        ? Boolean(req.body.can_manage_leads)
        : cur.can_manage_leads;

    let newPasswordHash = null;
    if (req.body.password !== undefined && String(req.body.password) !== '') {
      if (String(req.body.password).length < 6) {
        throw new AppError('Password must be at least 6 characters long.', 400);
      }
      newPasswordHash = await bcrypt.hash(String(req.body.password), 10);
    }

    const updated = await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE users
         SET full_name = $1, email = $2, role = $3, can_manage_leads = $4, is_active = $5,
             password_hash = COALESCE($6, password_hash), updated_at = NOW()
         WHERE id = $7
         RETURNING ${USER_FIELDS}`,
        [fullName, email, role, canManageLeads, isActive, newPasswordHash, id]
      );

      // Keep the displayed owner name on this person's leads in sync after a rename.
      if (fullName !== cur.full_name) {
        await client.query('UPDATE leads SET assigned_owner = $1 WHERE assigned_owner_id = $2', [
          fullName,
          id,
        ]);
      }
      return result.rows[0];
    });

    res.json({ user: updated });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'user id');
    if (id === req.user.id) {
      throw new AppError('You cannot delete your own account.', 400);
    }

    const existing = await query('SELECT id, role, is_active FROM users WHERE id = $1', [id]);
    if (existing.rowCount === 0) {
      throw new AppError('User not found.', 404);
    }
    if (existing.rows[0].role === 'admin' && (await countActiveAdmins(query, id)) === 0) {
      throw new AppError('At least one active Admin account must remain.', 400);
    }

    const leadsRes = await query(
      'SELECT COUNT(*)::int AS total FROM leads WHERE assigned_owner_id = $1',
      [id]
    );
    const leadTotal = leadsRes.rows[0].total;
    const reassignTo =
      req.query.reassign_to !== undefined && req.query.reassign_to !== ''
        ? parsePositiveInt(req.query.reassign_to, 'reassign_to')
        : null;

    if (leadTotal > 0 && reassignTo === null) {
      throw new AppError(
        `This user still has ${leadTotal} assigned lead(s). Reassign them first (or deactivate the account instead of deleting it).`,
        409
      );
    }
    if (reassignTo === id) {
      throw new AppError('Choose a different user to receive the leads.', 400);
    }

    await withTransaction(async (client) => {
      if (leadTotal > 0) {
        const target = await client.query(
          'SELECT id, full_name FROM users WHERE id = $1 AND is_active = TRUE',
          [reassignTo]
        );
        if (target.rowCount === 0) {
          throw new AppError('The user selected to receive the leads does not exist or is inactive.', 400);
        }
        const { id: newId, full_name: newName } = target.rows[0];
        await client.query(
          'UPDATE leads SET assigned_owner_id = $1, assigned_owner = $2 WHERE assigned_owner_id = $3',
          [newId, newName, id]
        );
        await client.query(
          'UPDATE follow_ups SET owner_id = $1, owner_name = $2 WHERE owner_id = $3',
          [newId, newName, id]
        );
        await client.query(
          'UPDATE meetings SET owner_id = $1, owner_name = $2 WHERE owner_id = $3',
          [newId, newName, id]
        );
      }
      await client.query('DELETE FROM users WHERE id = $1', [id]);
    });

    res.json({ deletedId: id, reassignedLeads: leadTotal });
  })
);

export default router;