import express from 'express';
import { query, withTransaction } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  addOwnerFilter,
  assertLeadOwnership,
  getAccessibleLead,
  getOwnerScope,
  isAdmin,
} from '../utils/access.js';
import {
  FOLLOW_UP_STATUSES,
  PRIORITIES,
  normalizeOptionalDate,
  parsePositiveInt,
  requireFields,
  validateEnum,
} from '../utils/validators.js';

const router = express.Router();

function toDateStr(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return new Date(d).toISOString().slice(0, 10);
}

/** Loads a follow-up and checks (through its lead) that this user may touch it. */
async function getAccessibleFollowUp(user, followUpId) {
  const res = await query(
    `SELECT f.*, l.assigned_owner_id AS lead_owner_id
     FROM follow_ups f
     JOIN leads l ON l.id = f.lead_id
     WHERE f.id = $1`,
    [followUpId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Follow-up not found.', 404);
  }
  assertLeadOwnership(user, { assigned_owner_id: res.rows[0].lead_owner_id }, 'Follow-up not found.');
  return res.rows[0];
}

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const params = [];
    const conditions = [];

    // SECURITY: salesperson -> only follow-ups of leads assigned to them.
    addOwnerFilter(getOwnerScope(req), params, conditions);

    if (req.query.country && req.query.country !== 'All') {
      params.push(String(req.query.country).trim());
      conditions.push(`LOWER(c.name) = LOWER($${params.length})`);
    }
    if (isAdmin(req.user) && req.query.owner && req.query.owner !== 'All') {
      params.push(`%${String(req.query.owner).trim()}%`);
      conditions.push(`f.owner_name ILIKE $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT f.*,
              l.company_name,
              l.contact_person,
              l.designation,
              l.email,
              l.phone,
              l.lead_status,
              l.assigned_owner,
              c.name AS country_name
       FROM follow_ups f
       JOIN leads l ON l.id = f.lead_id
       JOIN countries c ON c.id = l.country_id
       ${where}
       ORDER BY f.due_date ASC, f.id DESC`,
      params
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    const today = [];
    const upcoming = [];
    const overdue = [];
    const completed = [];

    for (const row of result.rows) {
      const dueStr = toDateStr(row.due_date);
      const enriched = {
        ...row,
        due_date_str: dueStr,
        is_overdue: row.status === 'Pending' && dueStr < todayStr,
      };

      if (row.status === 'Completed' || row.status === 'Cancelled') {
        completed.push(enriched);
      } else if (dueStr < todayStr) {
        overdue.push(enriched);
      } else if (dueStr === todayStr) {
        today.push(enriched);
      } else {
        upcoming.push(enriched);
      }
    }

    res.json({
      summary: {
        todayCount: today.length,
        upcomingCount: upcoming.length,
        overdueCount: overdue.length,
        pendingTotal: today.length + upcoming.length + overdue.length,
        completedCount: completed.length,
      },
      today,
      upcoming,
      overdue,
      completed,
      all: result.rows,
    });
  })
);

router.post(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['lead_id', 'next_action', 'due_date']);
    const leadId = parsePositiveInt(req.body.lead_id, 'lead_id');
    const dueDate = normalizeOptionalDate(req.body.due_date, 'due_date');
    const priority = req.body.priority || 'Medium';
    validateEnum(priority, PRIORITIES, 'priority');

    // SECURITY: you can only add follow-ups to leads you are allowed to see.
    const lead = await getAccessibleLead(req.user, leadId);
    // Owner = owner of the lead (never a name/id typed in the browser).
    const ownerId = lead.assigned_owner_id || req.user.id;
    const ownerName = lead.assigned_owner || req.user.full_name;

    const created = await withTransaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO follow_ups (
          lead_id, next_action, due_date, status, priority, owner_id, owner_name, notes, is_demo
        ) VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7, $8)
        RETURNING *`,
        [
          leadId,
          String(req.body.next_action).trim(),
          dueDate,
          priority,
          ownerId,
          ownerName,
          String(req.body.notes || '').trim(),
          lead.is_demo,
        ]
      );

      await client.query(
        `UPDATE leads
         SET next_action = $1, next_follow_up_date = $2, updated_at = NOW()
         WHERE id = $3`,
        [String(req.body.next_action).trim(), dueDate, leadId]
      );

      return insertRes.rows[0];
    });

    res.status(201).json({ followUp: created });
  })
);

router.put(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'follow-up id');
    const cur = await getAccessibleFollowUp(req.user, id);

    const status = req.body.status || cur.status;
    const priority = req.body.priority || cur.priority;
    validateEnum(status, FOLLOW_UP_STATUSES, 'status');
    validateEnum(priority, PRIORITIES, 'priority');

    const dueDate =
      req.body.due_date !== undefined
        ? normalizeOptionalDate(req.body.due_date, 'due_date')
        : toDateStr(cur.due_date);
    const nextAction =
      req.body.next_action !== undefined
        ? String(req.body.next_action).trim()
        : cur.next_action;

    const updated = await withTransaction(async (client) => {
      const completedAt =
        status === 'Completed' && cur.status !== 'Completed'
          ? new Date().toISOString()
          : status === 'Pending'
            ? null
            : cur.completed_at;

      const updateRes = await client.query(
        `UPDATE follow_ups
         SET next_action = $1,
             due_date = $2,
             status = $3,
             priority = $4,
             owner_name = $5,
             notes = $6,
             completed_at = $7,
             updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [
          nextAction,
          dueDate,
          status,
          priority,
          cur.owner_name,
          req.body.notes !== undefined ? String(req.body.notes).trim() : cur.notes,
          completedAt,
          id,
        ]
      );

      if (status === 'Completed' && cur.status !== 'Completed') {
        await client.query(
          `INSERT INTO outreach_activities (lead_id, activity_type, description, owner_id, owner_name, is_demo)
           VALUES ($1, 'Follow-up', $2, $3, $4, $5)`,
          [
            cur.lead_id,
            `Completed follow-up: ${nextAction}`,
            req.user.id,
            req.user.full_name,
            cur.is_demo,
          ]
        );
      } else if (status === 'Pending') {
        await client.query(
          `UPDATE leads SET next_action = $1, next_follow_up_date = $2, updated_at = NOW() WHERE id = $3`,
          [nextAction, dueDate, cur.lead_id]
        );
      }

      return updateRes.rows[0];
    });

    res.json({ followUp: updated });
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'follow-up id');
    await getAccessibleFollowUp(req.user, id);
    const result = await query('DELETE FROM follow_ups WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      throw new AppError('Follow-up not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

export default router;