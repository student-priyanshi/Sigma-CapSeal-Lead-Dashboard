import express from 'express';
import { query } from '../config/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { addOwnerFilter, getOwnerScope } from '../utils/access.js';

const router = express.Router();

function toDateStr(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return new Date(d).toISOString().slice(0, 10);
}

function getWeekStartIso(dateVal) {
  const d = new Date(dateVal);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + diffToMon);
  return utc.toISOString().slice(0, 10);
}

function isLeadQualified(lead) {
  if (lead.lead_status === 'Not Interested' || lead.lead_status === 'Lost') {
    return false;
  }
  return (
    Boolean(lead.is_qualified) ||
    lead.lead_status === 'Qualified' ||
    lead.lead_status === 'Won'
  );
}

function whereFrom(conditions) {
  return conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Performance numbers for any set of leads (company-wide or one salesperson). */
function buildPerformance(leads, activeMeetings, followUps, todayStr) {
  const total = leads.length;
  const won = leads.filter((l) => l.lead_status === 'Won').length;
  const lost = leads.filter((l) => l.lead_status === 'Lost').length;
  const notInterested = leads.filter((l) => l.lead_status === 'Not Interested').length;
  const qualified = leads.filter(isLeadQualified).length;
  const pending = followUps.filter((f) => f.status === 'Pending');
  return {
    totalLeads: total,
    qualifiedLeads: qualified,
    wonLeads: won,
    lostLeads: lost,
    notInterestedLeads: notInterested,
    activeLeads: Math.max(0, total - won - lost - notInterested),
    meetingsBooked: activeMeetings.length,
    pendingFollowUps: pending.length,
    overdueFollowUps: pending.filter((f) => toDateStr(f.due_date) < todayStr).length,
    // Conversion rate = Won leads / Total leads (in %)
    conversionRate: total > 0 ? round1((won / total) * 100) : 0,
    // Win rate = Won / (Won + Lost) (in %), only for closed deals
    winRate: won + lost > 0 ? round1((won / (won + lost)) * 100) : 0,
  };
}

router.get(
  '/overview',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
    const weekAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

    // SECURITY: ownerId is derived from the logged-in user.
    //   Admin  -> null (everything) or a chosen salesperson (?owner_id=)
    //   Sales  -> always their own id
    const ownerId = getOwnerScope(req);
    const leadParams = [];
    const leadConds = [];
    addOwnerFilter(ownerId, leadParams, leadConds);
    const leadWhere = whereFrom(leadConds);

    const [countriesRes, leadsRes, meetingsRes, followUpsRes] = await Promise.all([
      query('SELECT * FROM countries ORDER BY id ASC'),
      query(
        `SELECT l.*, c.name AS country_name, c.code AS country_code
         FROM leads l
         JOIN countries c ON c.id = l.country_id
         ${leadWhere}`,
        leadParams
      ),
      query(
        `SELECT m.*, c.name AS country_name
         FROM meetings m
         JOIN leads l ON l.id = m.lead_id
         JOIN countries c ON c.id = m.country_id
         ${leadWhere}`,
        leadParams
      ),
      query(
        `SELECT f.*
         FROM follow_ups f
         JOIN leads l ON l.id = f.lead_id
         ${leadWhere}`,
        leadParams
      ),
    ]);

    const countries = countriesRes.rows;
    const leads = leadsRes.rows;
    const meetings = meetingsRes.rows;
    const followUps = followUpsRes.rows;

    const totalLeads = leads.length;
    const newLeadsThisWeek = leads.filter(
      (l) => toDateStr(l.created_at) >= weekAgoStr
    ).length;

    // Qualified leads are kept strictly separate from Total leads.
    // Closed/Lost/Not Interested leads are never assumed Won or Qualified.
    const qualifiedLeads = leads.filter(isLeadQualified).length;
    const closedOrLostLeads = leads.filter(
      (l) => l.lead_status === 'Not Interested' || l.lead_status === 'Lost'
    ).length;
    const activeUnqualifiedLeads = Math.max(
      0,
      totalLeads - qualifiedLeads - closedOrLostLeads
    );

    const activeMeetings = meetings.filter((m) => m.status !== 'Cancelled');
    const meetingsBooked = activeMeetings.length;

    const pendingFollowUpsList = followUps.filter((f) => f.status === 'Pending');
    const pendingFollowUps = pendingFollowUpsList.length;
    const overdueFollowUps = pendingFollowUpsList.filter(
      (f) => toDateStr(f.due_date) < todayStr
    ).length;

    const totalTargetLeads = countries.reduce(
      (sum, c) => sum + Number(c.target_leads || 0),
      0
    );
    const targetAchievementPct =
      totalTargetLeads > 0
        ? Math.round((totalLeads / totalTargetLeads) * 1000) / 10
        : 0;

    const demoLeadCount = leads.filter((l) => l.is_demo).length;

    const countryDistribution = countries.map((c) => {
      const cLeads = leads.filter((l) => l.country_id === c.id);
      const cQualified = cLeads.filter(isLeadQualified).length;
      const cMeetings = activeMeetings.filter((m) => m.country_id === c.id);
      const tLeads = Number(c.target_leads || 0);
      return {
        id: c.id,
        country: c.name,
        code: c.code,
        totalLeads: cLeads.length,
        qualifiedLeads: cQualified,
        unqualifiedLeads: Math.max(0, cLeads.length - cQualified),
        meetingsBooked: cMeetings.length,
        confirmedMeetings: cMeetings.filter((m) => m.status === 'Confirmed').length,
        pendingConfirmationMeetings: cMeetings.filter(
          (m) => m.status === 'Pending Confirmation'
        ).length,
        targetLeads: tLeads,
        achievementPct:
          tLeads > 0 ? Math.round((cLeads.length / tLeads) * 1000) / 10 : 0,
      };
    });

    const qualifiedVsUnqualified = [
      { name: 'Qualified Leads', value: qualifiedLeads },
      { name: 'Active Unqualified', value: activeUnqualifiedLeads },
      { name: 'Not Interested / Lost', value: closedOrLostLeads },
    ];

    const meetingsByCountry = countryDistribution.map((c) => ({
      country: c.country,
      booked: c.meetingsBooked,
      confirmed: c.confirmedMeetings,
      pendingConfirmation: c.pendingConfirmationMeetings,
    }));

    // Build 8-week timeline buckets
    const weekBuckets = [];
    for (let i = 7; i >= 0; i -= 1) {
      const ref = new Date(today);
      ref.setUTCDate(ref.getUTCDate() - i * 7);
      const wk = getWeekStartIso(ref);
      weekBuckets.push({
        weekStart: wk,
        label: wk.slice(5),
        newLeads: 0,
        qualifiedLeads: 0,
        meetingsBooked: 0,
      });
    }
    const bucketMap = Object.fromEntries(weekBuckets.map((b) => [b.weekStart, b]));

    for (const l of leads) {
      const wk = getWeekStartIso(l.created_at);
      if (bucketMap[wk]) {
        bucketMap[wk].newLeads += 1;
        if (isLeadQualified(l)) {
          bucketMap[wk].qualifiedLeads += 1;
        }
      }
    }
    for (const m of activeMeetings) {
      const wk = getWeekStartIso(m.created_at);
      if (bucketMap[wk]) {
        bucketMap[wk].meetingsBooked += 1;
      }
    }

    const statuses = [
      'New',
      'Contacted',
      'Responded',
      'Interested',
      'Qualified',
      'Meeting Booked',
      'Won',
      'Not Interested',
      'Lost',
    ];
    const statusBreakdown = statuses.map((status) => ({
      status,
      count: leads.filter((l) => l.lead_status === status).length,
    }));

    const performance = buildPerformance(leads, activeMeetings, followUps, todayStr);

    let scopeOwner = null;
    if (ownerId !== null) {
      const ownerRes = await query('SELECT id, full_name, email FROM users WHERE id = $1', [ownerId]);
      scopeOwner = ownerRes.rows[0] || null;
    }

    res.json({
      scope: ownerId === null ? 'company' : 'personal',
      owner: scopeOwner,
      performance,
      kpis: {
        totalLeads,
        newLeadsThisWeek,
        qualifiedLeads,
        meetingsBooked,
        pendingFollowUps,
        overdueFollowUps,
        totalTargetLeads,
        targetAchievementPct,
        demoLeadCount,
      },
      countryDistribution,
      qualifiedVsUnqualified,
      meetingsByCountry,
      weeklyPerformance: weekBuckets,
      targetVsAchievement: countryDistribution.map((c) => ({
        country: c.country,
        target: c.targetLeads,
        achieved: c.totalLeads,
        qualified: c.qualifiedLeads,
      })),
      statusBreakdown,
    });
  })
);

router.get(
  '/opportunities-blockers',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const countryFilter = req.query.country ? String(req.query.country).trim() : '';
    const ownerId = getOwnerScope(req);

    const params = [];
    const conditions = [];
    if (countryFilter && countryFilter !== 'All') {
      params.push(countryFilter);
      conditions.push(`LOWER(c.name) = LOWER($${params.length})`);
    }
    addOwnerFilter(ownerId, params, conditions);
    const where = whereFrom(conditions);

    const [leadsRes, meetingsRes] = await Promise.all([
      query(
        `SELECT l.*, c.name AS country_name, c.code AS country_code
         FROM leads l
         JOIN countries c ON c.id = l.country_id
         ${where}
         ORDER BY l.updated_at DESC`,
        params
      ),
      query(
        `SELECT m.*, l.company_name, l.contact_person, l.designation, l.priority, l.email, c.name AS country_name
         FROM meetings m
         JOIN leads l ON l.id = m.lead_id
         JOIN countries c ON c.id = m.country_id
         ${where}
         ORDER BY m.scheduled_at ASC`,
        params
      ),
    ]);

    const leads = leadsRes.rows;
    const meetings = meetingsRes.rows;

    const highPriorityCompanies = leads.filter(
      (l) =>
        l.priority === 'High' &&
        l.lead_status !== 'Not Interested' &&
        l.lead_status !== 'Lost'
    );
    const interestedProspects = leads.filter(
      (l) => l.lead_status === 'Interested' || l.lead_status === 'Responded'
    );
    const meetingsPendingConfirmation = meetings.filter(
      (m) => m.status === 'Pending Confirmation'
    );
    const noResponseCompanies = leads.filter(
      (l) => l.blocker_type === 'no_response'
    );
    const wrongContactDetails = leads.filter(
      (l) => l.blocker_type === 'wrong_contact'
    );
    const otherBlockers = leads.filter((l) => l.blocker_type === 'other');

    res.json({
      highPriorityCompanies,
      interestedProspects,
      meetingsPendingConfirmation,
      noResponseCompanies,
      wrongContactDetails,
      otherBlockers,
    });
  })
);

/**
 * ADMIN ONLY: performance of every salesperson (and the company total).
 */
router.get(
  '/salespeople',
  authenticateToken,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const todayStr = new Date().toISOString().slice(0, 10);

    const [usersRes, leadsRes, meetingsRes, followUpsRes] = await Promise.all([
      query(
        `SELECT id, full_name, email, role, can_manage_leads, is_active
         FROM users ORDER BY full_name ASC`
      ),
      query('SELECT id, assigned_owner_id, lead_status, is_qualified FROM leads'),
      query(
        `SELECT m.status, l.assigned_owner_id
         FROM meetings m JOIN leads l ON l.id = m.lead_id`
      ),
      query(
        `SELECT f.status, f.due_date, l.assigned_owner_id
         FROM follow_ups f JOIN leads l ON l.id = f.lead_id`
      ),
    ]);

    const rows = usersRes.rows
      // Show every non-admin account, plus any admin that actually owns leads.
      .filter(
        (u) =>
          u.role !== 'admin' || leadsRes.rows.some((l) => l.assigned_owner_id === u.id)
      )
      .map((u) => {
        const uLeads = leadsRes.rows.filter((l) => l.assigned_owner_id === u.id);
        const uMeetings = meetingsRes.rows.filter(
          (m) => m.assigned_owner_id === u.id && m.status !== 'Cancelled'
        );
        const uFollowUps = followUpsRes.rows.filter((f) => f.assigned_owner_id === u.id);
        return { ...u, ...buildPerformance(uLeads, uMeetings, uFollowUps, todayStr) };
      });

    const unassignedLeads = leadsRes.rows.filter((l) => l.assigned_owner_id === null).length;
    const activeMeetings = meetingsRes.rows.filter((m) => m.status !== 'Cancelled');

    res.json({
      salespeople: rows,
      unassignedLeads,
      company: buildPerformance(leadsRes.rows, activeMeetings, followUpsRes.rows, todayStr),
    });
  })
);

export default router;