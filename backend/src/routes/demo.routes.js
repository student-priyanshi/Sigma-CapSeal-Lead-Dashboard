import express from 'express';
import { query } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { seedDemoData } from '../db/seedDemo.js';
import { clearDemoData } from '../db/clearDemo.js';

const router = express.Router();

router.get(
  '/status',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const [leadsRes, reportsRes] = await Promise.all([
      query('SELECT COUNT(*)::int AS cnt FROM leads WHERE is_demo = TRUE'),
      query('SELECT COUNT(*)::int AS cnt FROM weekly_reports WHERE is_demo = TRUE'),
    ]);
    res.json({
      hasDemoData: leadsRes.rows[0].cnt > 0 || reportsRes.rows[0].cnt > 0,
      demoLeadCount: leadsRes.rows[0].cnt,
      demoReportCount: reportsRes.rows[0].cnt,
    });
  })
);

router.post(
  '/seed',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const result = await seedDemoData();
    res.json({ message: 'Demo sample data loaded.', ...result });
  })
);

router.post(
  '/clear',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const result = await clearDemoData();
    res.json({ message: 'Demo sample data cleared.', ...result });
  })
);

export default router;
