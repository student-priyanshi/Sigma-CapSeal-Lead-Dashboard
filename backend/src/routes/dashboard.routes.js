import express from 'express';
import { query } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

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
  return Boolean(lead.is_qualified) || lead.lead_status === 'Qualified';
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

    const [countriesRes, leadsRes, meetingsRes, followUpsRes] = await Promise.all([
      query('SELECT * FROM countries ORDER BY id ASC'),
      query(
        `SELECT l.*, c.name AS country_name, c.code AS country_code
         FROM leads l
         JOIN countries c ON c.id = l.country_id`
      ),
      query(
        `SELECT m.*, c.name AS country_name
         FROM meetings m
         JOIN countries c ON c.id = m.country_id`
      ),
      query('SELECT * FROM follow_ups'),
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
      'Not Interested',
      'Lost',
    ];
    const statusBreakdown = statuses.map((status) => ({
      status,
      count: leads.filter((l) => l.lead_status === status).length,
    }));

    res.json({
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

    const params = [];
    let whereCountry = '';
    if (countryFilter && countryFilter !== 'All') {
      params.push(countryFilter);
      whereCountry = 'WHERE LOWER(c.name) = LOWER($1)';
    }

    const [leadsRes, meetingsRes] = await Promise.all([
      query(
        `SELECT l.*, c.name AS country_name, c.code AS country_code
         FROM leads l
         JOIN countries c ON c.id = l.country_id
         ${whereCountry}
         ORDER BY l.updated_at DESC`,
        params
      ),
      query(
        `SELECT m.*, l.company_name, l.contact_person, l.designation, l.priority, l.email, c.name AS country_name
         FROM meetings m
         JOIN leads l ON l.id = m.lead_id
         JOIN countries c ON c.id = m.country_id
         ${whereCountry}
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

export default router;
