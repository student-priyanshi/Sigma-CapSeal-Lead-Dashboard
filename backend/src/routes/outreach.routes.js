import express from 'express';
import { query, withTransaction } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertLeadOwnership, getAccessibleLead } from '../utils/access.js';
import {
  ACTIVITY_TYPES,
  parsePositiveInt,
  requireFields,
  validateEnum,
} from '../utils/validators.js';

const router = express.Router();

router.get(
  '/lead/:leadId',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const leadId = parsePositiveInt(req.params.leadId, 'leadId');
    await getAccessibleLead(req.user, leadId);
    const result = await query(
      `SELECT * FROM outreach_activities
       WHERE lead_id = $1
       ORDER BY activity_date DESC, id DESC`,
      [leadId]
    );
    res.json({ activities: result.rows });
  })
);

router.post(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['lead_id', 'activity_type', 'description']);
    const leadId = parsePositiveInt(req.body.lead_id, 'lead_id');
    validateEnum(req.body.activity_type, ACTIVITY_TYPES, 'activity_type');

    const lead = await getAccessibleLead(req.user, leadId);

    const activityDate = req.body.activity_date
      ? new Date(req.body.activity_date)
      : new Date();
    if (Number.isNaN(activityDate.getTime())) {
      throw new AppError('Invalid activity_date.', 400);
    }

    // The activity is logged by the signed-in user (name/id typed in the browser are ignored).
    const ownerName = req.user.full_name;
    const description = String(req.body.description).trim();

    const activity = await withTransaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO outreach_activities (
          lead_id, activity_date, activity_type, description, owner_id, owner_name, is_demo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
        [
          leadId,
          activityDate.toISOString(),
          req.body.activity_type,
          description,
          req.user.id,
          ownerName,
          lead.is_demo,
        ]
      );

      if (
        req.body.activity_type === 'Reply Received' ||
        req.body.update_last_response
      ) {
        await client.query(
          `UPDATE leads
           SET last_response = $1,
               last_response_date = $2,
               updated_at = NOW()
           WHERE id = $3`,
          [description, activityDate.toISOString().slice(0, 10), leadId]
        );
      } else if (!lead.outreach_date) {
        await client.query(
          `UPDATE leads
           SET outreach_date = $1, updated_at = NOW()
           WHERE id = $2`,
          [activityDate.toISOString().slice(0, 10), leadId]
        );
      }

      return insertRes.rows[0];
    });

    res.status(201).json({ activity });
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'activity id');
    const found = await query(
      `SELECT l.assigned_owner_id
       FROM outreach_activities a
       JOIN leads l ON l.id = a.lead_id
       WHERE a.id = $1`,
      [id]
    );
    if (found.rowCount === 0) {
      throw new AppError('Outreach activity not found.', 404);
    }
    assertLeadOwnership(req.user, found.rows[0], 'Outreach activity not found.');
    const result = await query(
      'DELETE FROM outreach_activities WHERE id = $1 RETURNING id',
      [id]
    );
    if (result.rowCount === 0) {
      throw new AppError('Outreach activity not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

export default router;