import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { parsePositiveInt } from './validators.js';

/**
 * Role-based access helpers.
 *
 * Roles stored in users.role:
 *   - 'admin'   -> sees and manages everything.
 *   - 'sales'   -> Salesperson: sees ONLY leads where leads.assigned_owner_id = their own user id.
 *   - 'manager' -> (legacy role) treated exactly like a salesperson (own data only).
 *
 * The user id ALWAYS comes from the verified JWT (req.user, loaded in authenticateToken),
 * never from the request body / query string.
 */

export function isAdmin(user) {
  return user?.role === 'admin';
}

/** Every signed-in user (Admin or Salesperson) can add / import their own leads. */
export function canCreateLeads(user) {
  return Boolean(user);
}

/** Only the Admin can delete leads (keeps everybody's performance numbers safe). */
export function canDeleteLeads(user) {
  return isAdmin(user);
}

/**
 * Returns the owner id that all list/report queries must be filtered by.
 *   - Admin:       null  (= no filter, everything)  OR a salesperson id if ?owner_id=<id> is sent
 *   - Salesperson: ALWAYS their own id. Sending another owner_id is rejected (403).
 */
export function getOwnerScope(req) {
  const user = req.user;
  const raw = req.query?.owner_id;
  const hasRaw = raw !== undefined && raw !== null && String(raw).trim() !== '' && raw !== 'all';

  if (isAdmin(user)) {
    return hasRaw ? parsePositiveInt(raw, 'owner_id') : null;
  }

  if (hasRaw && String(raw) !== String(user.id)) {
    throw new AppError('You can only access your own data.', 403);
  }
  return user.id;
}

/** Adds "<column> = $n" to the SQL conditions when an owner scope is active. */
export function addOwnerFilter(ownerId, params, conditions, column = 'l.assigned_owner_id') {
  if (ownerId === null || ownerId === undefined) return;
  params.push(ownerId);
  conditions.push(`${column} = $${params.length}`);
}

/** Rows (leads) this user is allowed to touch. Returns 404 (not 403) so IDs cannot be probed. */
export async function getAccessibleLead(user, leadId, runQuery = query) {
  const res = await runQuery('SELECT * FROM leads WHERE id = $1', [leadId]);
  if (res.rowCount === 0) {
    throw new AppError('Lead not found.', 404);
  }
  const lead = res.rows[0];
  if (!isAdmin(user) && lead.assigned_owner_id !== user.id) {
    throw new AppError('Lead not found.', 404);
  }
  return lead;
}

/** Checks a child record (follow-up / meeting / activity) via the lead it belongs to. */
export function assertLeadOwnership(user, lead, notFoundMessage) {
  if (!isAdmin(user) && lead.assigned_owner_id !== user.id) {
    throw new AppError(notFoundMessage, 404);
  }
}

/**
 * Resolves the user a lead should be assigned to. The owner NAME is always taken from the
 * users table - the name sent by the browser is never trusted.
 * Returns { id, name } or { id: null, name: '' } for "unassigned".
 */
export async function resolveAssignee(runQuery, { assignedOwnerId, assignedOwnerText }) {
  if (assignedOwnerId !== undefined) {
    if (assignedOwnerId === null || assignedOwnerId === '') {
      return { id: null, name: '' };
    }
    const id = parsePositiveInt(assignedOwnerId, 'assigned_owner_id');
    const res = await runQuery(
      'SELECT id, full_name FROM users WHERE id = $1 AND is_active = TRUE',
      [id]
    );
    if (res.rowCount === 0) {
      throw new AppError('Selected salesperson does not exist or is inactive.', 400);
    }
    return { id: res.rows[0].id, name: res.rows[0].full_name };
  }

  // Backwards compatible: older forms only sent a free-text owner name / email.
  const text = String(assignedOwnerText || '').trim();
  if (text) {
    const res = await runQuery(
      `SELECT id, full_name FROM users
       WHERE is_active = TRUE AND (LOWER(full_name) = LOWER($1) OR LOWER(email) = LOWER($1))
       LIMIT 1`,
      [text]
    );
    if (res.rowCount > 0) {
      return { id: res.rows[0].id, name: res.rows[0].full_name };
    }
  }
  return null; // caller decides the default
}