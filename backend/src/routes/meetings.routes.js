import express from 'express';
import { query, withTransaction } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  addOwnerFilter,
  assertLeadOwnership,
  getAccessibleLead,
  getOwnerScope,
} from '../utils/access.js';
import {
  MEETING_STATUSES,
  parsePositiveInt,
  requireFields,
  validateEnum,
} from '../utils/validators.js';

const router = express.Router();

/** Loads a meeting and checks (through its lead) that this user may touch it. */
async function getAccessibleMeeting(user, meetingId) {
  const res = await query(
    `SELECT m.*, l.assigned_owner_id AS lead_owner_id
     FROM meetings m
     JOIN leads l ON l.id = m.lead_id
     WHERE m.id = $1`,
    [meetingId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Meeting not found.', 404);
  }
  assertLeadOwnership(user, { assigned_owner_id: res.rows[0].lead_owner_id }, 'Meeting not found.');
  return res.rows[0];
}

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const conditions = [];
    const params = [];

    // SECURITY: salesperson -> only meetings of leads assigned to them.
    addOwnerFilter(getOwnerScope(req), params, conditions);

    if (req.query.country && req.query.country !== 'All') {
      params.push(String(req.query.country).trim());
      conditions.push(`LOWER(c.name) = LOWER($${params.length})`);
    }
    if (req.query.status && req.query.status !== 'All') {
      params.push(String(req.query.status).trim());
      conditions.push(`m.status = $${params.length}`);
    }
    if (req.query.lead_id) {
      params.push(parsePositiveInt(req.query.lead_id, 'lead_id'));
      conditions.push(`m.lead_id = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT m.*, l.company_name, l.contact_person, l.designation, l.priority, c.name AS country_name
       FROM meetings m
       JOIN leads l ON l.id = m.lead_id
       JOIN countries c ON c.id = m.country_id
       ${where}
       ORDER BY m.scheduled_at ASC`,
      params
    );

    res.json({ meetings: result.rows });
  })
);

router.post(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['lead_id', 'title', 'scheduled_at']);
    const leadId = parsePositiveInt(req.body.lead_id, 'lead_id');
    const status = req.body.status || 'Pending Confirmation';
    validateEnum(status, MEETING_STATUSES, 'status');

    const scheduledAt = new Date(req.body.scheduled_at);
    if (Number.isNaN(scheduledAt.getTime())) {
      throw new AppError('Invalid scheduled_at date/time.', 400);
    }

    // SECURITY: you can only book meetings on leads you are allowed to see.
    const lead = await getAccessibleLead(req.user, leadId);

    // Meeting owner = owner of the lead (names / ids typed in the browser are ignored).
    const meetingOwnerId = lead.assigned_owner_id || req.user.id;
    const ownerName = lead.assigned_owner || req.user.full_name;

    const meeting = await withTransaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO meetings (
          lead_id, country_id, title, scheduled_at, status, meeting_mode,
          location_or_link, owner_id, owner_name, notes, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        RETURNING *`,
        [
          leadId,
          lead.country_id,
          String(req.body.title).trim(),
          scheduledAt.toISOString(),
          status,
          String(req.body.meeting_mode || 'Trade Show Booth').trim(),
          String(req.body.location_or_link || '').trim(),
          meetingOwnerId,
          ownerName,
          String(req.body.notes || '').trim(),
          lead.is_demo,
        ]
      );

      if (
        req.body.update_lead_status !== false &&
        status !== 'Cancelled' &&
        lead.lead_status !== 'Meeting Booked' &&
        lead.lead_status !== 'Won'
      ) {
        await client.query(
          `UPDATE leads SET lead_status = 'Meeting Booked', updated_at = NOW() WHERE id = $1`,
          [leadId]
        );
      }

      await client.query(
        `INSERT INTO outreach_activities (lead_id, activity_type, description, owner_id, owner_name, is_demo)
         VALUES ($1, 'Meeting Discussion', $2, $3, $4, $5)`,
        [
          leadId,
          `Scheduled meeting "${String(req.body.title).trim()}" (${status}) for ${scheduledAt.toISOString().slice(0, 16).replace('T', ' ')}.`,
          req.user.id,
          req.user.full_name,
          lead.is_demo,
        ]
      );

      return insertRes.rows[0];
    });

    res.status(201).json({ meeting });
  })
);

router.put(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'meeting id');
    const cur = await getAccessibleMeeting(req.user, id);

    const status = req.body.status || cur.status;
    validateEnum(status, MEETING_STATUSES, 'status');

    let scheduledAt = cur.scheduled_at;
    if (req.body.scheduled_at) {
      const parsed = new Date(req.body.scheduled_at);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError('Invalid scheduled_at date/time.', 400);
      }
      scheduledAt = parsed.toISOString();
    }

    const result = await query(
      `UPDATE meetings
       SET title = $1,
           scheduled_at = $2,
           status = $3,
           meeting_mode = $4,
           location_or_link = $5,
           owner_name = $6,
           notes = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        req.body.title !== undefined ? String(req.body.title).trim() : cur.title,
        scheduledAt,
        status,
        req.body.meeting_mode !== undefined
          ? String(req.body.meeting_mode).trim()
          : cur.meeting_mode,
        req.body.location_or_link !== undefined
          ? String(req.body.location_or_link).trim()
          : cur.location_or_link,
        cur.owner_name,
        req.body.notes !== undefined ? String(req.body.notes).trim() : cur.notes,
        id,
      ]
    );

    res.json({ meeting: result.rows[0] });
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'meeting id');
    await getAccessibleMeeting(req.user, id);
    const result = await query('DELETE FROM meetings WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      throw new AppError('Meeting not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

export default router;