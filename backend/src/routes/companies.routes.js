import express from 'express';
import { query } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { parsePositiveInt, requireFields, validateEnum } from '../utils/validators.js';

const router = express.Router();
const COMPANY_TARGET_STATUSES = ['Target', 'In Outreach', 'Engaged', 'Blocked'];

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const params = [];
    let where = '';
    if (req.query.country) {
      params.push(String(req.query.country).trim());
      where = 'WHERE LOWER(c.name) = LOWER($1)';
    }

    const result = await query(
      `SELECT co.*, c.name AS country_name
       FROM companies co
       JOIN countries c ON c.id = co.country_id
       ${where}
       ORDER BY co.created_at DESC`,
      params
    );

    res.json({ companies: result.rows });
  })
);

router.post(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['name', 'country']);
    validateEnum(req.body.target_status, COMPANY_TARGET_STATUSES, 'target_status');

    const cRes = await query(
      'SELECT id FROM countries WHERE LOWER(name) = LOWER($1)',
      [String(req.body.country).trim()]
    );
    if (cRes.rowCount === 0) {
      throw new AppError(`Unknown country "${req.body.country}".`, 400);
    }

    const result = await query(
      `INSERT INTO companies (
        name, website, country_id, industry, target_status, decision_maker_count, notes, is_demo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
      RETURNING *`,
      [
        String(req.body.name).trim(),
        String(req.body.website || '').trim(),
        cRes.rows[0].id,
        String(req.body.industry || '').trim(),
        req.body.target_status || 'Target',
        Number(req.body.decision_maker_count || 0),
        String(req.body.notes || '').trim(),
      ]
    );

    res.status(201).json({ company: result.rows[0] });
  })
);

router.put(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'company id');
    const existing = await query('SELECT * FROM companies WHERE id = $1', [id]);
    if (existing.rowCount === 0) {
      throw new AppError('Company not found.', 404);
    }
    const cur = existing.rows[0];
    validateEnum(req.body.target_status, COMPANY_TARGET_STATUSES, 'target_status');

    let countryId = cur.country_id;
    if (req.body.country) {
      const cRes = await query(
        'SELECT id FROM countries WHERE LOWER(name) = LOWER($1)',
        [String(req.body.country).trim()]
      );
      if (cRes.rowCount === 0) {
        throw new AppError(`Unknown country "${req.body.country}".`, 400);
      }
      countryId = cRes.rows[0].id;
    }

    const result = await query(
      `UPDATE companies
       SET name = $1,
           website = $2,
           country_id = $3,
           industry = $4,
           target_status = $5,
           decision_maker_count = $6,
           notes = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        req.body.name !== undefined ? String(req.body.name).trim() : cur.name,
        req.body.website !== undefined ? String(req.body.website).trim() : cur.website,
        countryId,
        req.body.industry !== undefined ? String(req.body.industry).trim() : cur.industry,
        req.body.target_status || cur.target_status,
        req.body.decision_maker_count !== undefined
          ? Number(req.body.decision_maker_count)
          : cur.decision_maker_count,
        req.body.notes !== undefined ? String(req.body.notes).trim() : cur.notes,
        id,
      ]
    );

    res.json({ company: result.rows[0] });
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'company id');
    const result = await query('DELETE FROM companies WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      throw new AppError('Company not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

export default router;
