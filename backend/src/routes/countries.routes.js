import express from 'express';
import { query } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { LEAD_STATUSES, parsePositiveInt } from '../utils/validators.js';

const router = express.Router();

function toDateStr(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return new Date(d).toISOString().slice(0, 10);
}

function isLeadQualified(lead) {
  if (lead.lead_status === 'Not Interested' || lead.lead_status === 'Lost') {
    return false;
  }
  return Boolean(lead.is_qualified) || lead.lead_status === 'Qualified';
}

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
    const weekAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

    const [countriesRes, companiesRes, leadsRes, meetingsRes, followUpsRes] =
      await Promise.all([
        query('SELECT * FROM countries ORDER BY id ASC'),
        query('SELECT * FROM companies'),
        query('SELECT * FROM leads'),
        query('SELECT * FROM meetings'),
        query(
          `SELECT f.*, l.country_id
           FROM follow_ups f
           JOIN leads l ON l.id = f.lead_id`
        ),
      ]);

    const countries = countriesRes.rows.map((c) => {
      const cCompanies = companiesRes.rows.filter((co) => co.country_id === c.id);
      const cLeads = leadsRes.rows.filter((l) => l.country_id === c.id);
      const cMeetings = meetingsRes.rows.filter(
        (m) => m.country_id === c.id && m.status !== 'Cancelled'
      );
      const cFollowUps = followUpsRes.rows.filter(
        (f) => f.country_id === c.id && f.status === 'Pending'
      );

      const totalLeads = cLeads.length;
      const newLeadsThisWeek = cLeads.filter(
        (l) => toDateStr(l.created_at) >= weekAgoStr
      ).length;
      const qualifiedLeads = cLeads.filter(isLeadQualified).length;
      const decisionMakers = cLeads.filter((l) => l.is_decision_maker).length;
      const blockersCount = cLeads.filter(
        (l) => l.blocker_type && l.blocker_type !== 'none'
      ).length;
      const overdueFollowUps = cFollowUps.filter(
        (f) => toDateStr(f.due_date) < todayStr
      ).length;

      const targetLeads = Number(c.target_leads || 0);
      const targetAchievementPct =
        targetLeads > 0 ? Math.round((totalLeads / targetLeads) * 1000) / 10 : 0;

      return {
        ...c,
        metrics: {
          targetCompanies: Number(c.target_companies || 0),
          trackedCompanies: cCompanies.length,
          decisionMakers,
          targetDecisionMakers: Number(c.target_decision_makers || 0),
          totalLeads,
          newLeadsThisWeek,
          qualifiedLeads,
          meetingsBooked: cMeetings.length,
          pendingFollowUps: cFollowUps.length,
          overdueFollowUps,
          blockersCount,
          targetAchievementPct,
        },
      };
    });

    res.json({ countries });
  })
);

router.get(
  '/:countryName',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const countryParam = String(req.params.countryName || '').trim();
    const countryRes = await query(
      'SELECT * FROM countries WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($1)',
      [countryParam]
    );

    if (countryRes.rowCount === 0) {
      throw new AppError(`Country "${countryParam}" not found.`, 404);
    }
    const country = countryRes.rows[0];

    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
    const weekAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

    const [companiesRes, leadsRes, meetingsRes, followUpsRes] = await Promise.all([
      query(
        'SELECT * FROM companies WHERE country_id = $1 ORDER BY created_at DESC',
        [country.id]
      ),
      query(
        `SELECT l.*, c.name AS country_name
         FROM leads l
         JOIN countries c ON c.id = l.country_id
         WHERE l.country_id = $1
         ORDER BY l.updated_at DESC`,
        [country.id]
      ),
      query(
        `SELECT m.*, l.company_name, l.contact_person
         FROM meetings m
         JOIN leads l ON l.id = m.lead_id
         WHERE m.country_id = $1
         ORDER BY m.scheduled_at ASC`,
        [country.id]
      ),
      query(
        `SELECT f.*, l.company_name, l.contact_person, l.priority AS lead_priority
         FROM follow_ups f
         JOIN leads l ON l.id = f.lead_id
         WHERE l.country_id = $1 AND f.status = 'Pending'
         ORDER BY f.due_date ASC`,
        [country.id]
      ),
    ]);

    const companies = companiesRes.rows;
    const leads = leadsRes.rows;
    const meetings = meetingsRes.rows;
    const activeMeetings = meetings.filter((m) => m.status !== 'Cancelled');
    const pendingFollowUpsList = followUpsRes.rows;

    const totalLeads = leads.length;
    const newLeadsThisWeek = leads.filter(
      (l) => toDateStr(l.created_at) >= weekAgoStr
    ).length;
    const qualifiedLeads = leads.filter(isLeadQualified).length;
    const decisionMakersList = leads.filter((l) => l.is_decision_maker);
    const blockersList = leads.filter(
      (l) => l.blocker_type && l.blocker_type !== 'none'
    );

    const targetLeads = Number(country.target_leads || 0);
    const targetAchievementPct =
      targetLeads > 0 ? Math.round((totalLeads / targetLeads) * 1000) / 10 : 0;

    const statusDistribution = LEAD_STATUSES.map((status) => ({
      status,
      count: leads.filter((l) => l.lead_status === status).length,
    }));

    res.json({
      country,
      metrics: {
        targetCompanies: Number(country.target_companies || 0),
        trackedCompanies: companies.length,
        decisionMakers: decisionMakersList.length,
        targetDecisionMakers: Number(country.target_decision_makers || 0),
        totalLeads,
        newLeadsThisWeek,
        qualifiedLeads,
        meetingsBooked: activeMeetings.length,
        pendingFollowUps: pendingFollowUpsList.length,
        overdueFollowUps: pendingFollowUpsList.filter(
          (f) => toDateStr(f.due_date) < todayStr
        ).length,
        blockersCount: blockersList.length,
        targetAchievementPct,
      },
      companies,
      decisionMakers: decisionMakersList,
      leads,
      meetings,
      pendingFollowUps: pendingFollowUpsList,
      blockers: blockersList,
      statusDistribution,
    });
  })
);

router.put(
  '/:id/targets',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'country id');
    const existing = await query('SELECT * FROM countries WHERE id = $1', [id]);
    if (existing.rowCount === 0) {
      throw new AppError('Country not found.', 404);
    }
    const current = existing.rows[0];

    const toNonNegInt = (val, fallback) => {
      if (val === undefined || val === null || val === '') return fallback;
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) {
        throw new AppError('Target values must be non-negative numbers.', 400);
      }
      return Math.round(n);
    };

    const result = await query(
      `UPDATE countries
       SET trade_show_name = $1,
           target_companies = $2,
           target_decision_makers = $3,
           target_leads = $4,
           target_qualified_leads = $5,
           target_meetings = $6,
           notes = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        req.body.trade_show_name !== undefined
          ? String(req.body.trade_show_name).trim()
          : current.trade_show_name,
        toNonNegInt(req.body.target_companies, current.target_companies),
        toNonNegInt(req.body.target_decision_makers, current.target_decision_makers),
        toNonNegInt(req.body.target_leads, current.target_leads),
        toNonNegInt(req.body.target_qualified_leads, current.target_qualified_leads),
        toNonNegInt(req.body.target_meetings, current.target_meetings),
        req.body.notes !== undefined ? String(req.body.notes).trim() : current.notes,
        id,
      ]
    );

    res.json({ country: result.rows[0] });
  })
);

export default router;
