import express from 'express';
import PDFDocument from 'pdfkit';
import XLSX from 'xlsx';
import { query } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { isAdmin } from '../utils/access.js';
import {
  getMondayThursdayMeta,
  getScheduleMondaysAndThursdays,
} from '../utils/reportDates.js';
import { normalizeOptionalDate, parsePositiveInt } from '../utils/validators.js';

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
  return (
    Boolean(lead.is_qualified) ||
    lead.lead_status === 'Qualified' ||
    lead.lead_status === 'Won'
  );
}

function parseArrayField(val, fallback = []) {
  if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x).trim()).filter(Boolean);
    } catch {
      return val
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return fallback;
}

/**
 * Report visibility:
 *   owner_id = 0        -> company-wide report (created by Admin)  -> Admin only
 *   owner_id = <user>   -> personal report of that salesperson     -> that salesperson (+ Admin)
 */
function canAccessReport(user, report) {
  return isAdmin(user) || Number(report.owner_id) === user.id;
}

async function loadReportOr404(user, id) {
  const result = await query(
    `SELECT wr.*, u.full_name AS generated_by_name, ou.full_name AS owner_name
     FROM weekly_reports wr
     LEFT JOIN users u ON u.id = wr.generated_by
     LEFT JOIN users ou ON ou.id = wr.owner_id
     WHERE wr.id = $1`,
    [id]
  );
  if (result.rowCount === 0 || !canAccessReport(user, result.rows[0])) {
    throw new AppError('Report not found.', 404);
  }
  return result.rows[0];
}

router.get(
  '/schedule',
  authenticateToken,
  asyncHandler(async (req, res) => {
    res.json({ scheduleDates: getScheduleMondaysAndThursdays(8, 2) });
  })
);

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const params = [];
    const conditions = [];
    if (req.query.country_scope && req.query.country_scope !== 'All') {
      params.push(String(req.query.country_scope).trim());
      conditions.push(`wr.country_scope = $${params.length}`);
    }

    // SECURITY: salesperson -> only their own reports. Admin -> all (optionally ?owner_id=).
    if (!isAdmin(req.user)) {
      params.push(req.user.id);
      conditions.push(`wr.owner_id = $${params.length}`);
    } else if (req.query.owner_id !== undefined && req.query.owner_id !== '' && req.query.owner_id !== 'all') {
      params.push(parsePositiveInt(req.query.owner_id, 'owner_id'));
      conditions.push(`wr.owner_id = $${params.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT wr.*, u.full_name AS generated_by_name, ou.full_name AS owner_name
       FROM weekly_reports wr
       LEFT JOIN users u ON u.id = wr.generated_by
       LEFT JOIN users ou ON ou.id = wr.owner_id
       ${where}
       ORDER BY wr.report_date DESC, wr.id DESC`,
      params
    );
    res.json({ reports: result.rows });
  })
);

router.get(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'report id');
    const report = await loadReportOr404(req.user, id);
    res.json({ report });
  })
);

router.post(
  '/generate',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const reportDate = normalizeOptionalDate(req.body.report_date, 'report_date');
    if (!reportDate) {
      throw new AppError('report_date is required (must be a Monday or Thursday).', 400);
    }

    const meta = getMondayThursdayMeta(reportDate);
    const countryScope = String(req.body.country_scope || 'All').trim();

    // SECURITY: whose data goes into this report?
    //   Salesperson -> always their own data (personal report, owner_id = their id)
    //   Admin       -> company-wide (owner_id = 0), or one salesperson if body.owner_id is sent
    let reportOwnerId = 0;
    if (!isAdmin(req.user)) {
      reportOwnerId = req.user.id;
    } else if (req.body.owner_id !== undefined && req.body.owner_id !== null && req.body.owner_id !== '') {
      reportOwnerId = parsePositiveInt(req.body.owner_id, 'owner_id');
      const ownerCheck = await query('SELECT id FROM users WHERE id = $1', [reportOwnerId]);
      if (ownerCheck.rowCount === 0) {
        throw new AppError('Selected salesperson does not exist.', 400);
      }
    }
    const ownerAnd = reportOwnerId === 0 ? '' : ' AND l.assigned_owner_id = $1';
    const ownerWhere = reportOwnerId === 0 ? '' : 'WHERE l.assigned_owner_id = $1';
    const ownerParams = reportOwnerId === 0 ? [] : [reportOwnerId];

    const [countriesRes, leadsRes, meetingsRes, followUpsRes] = await Promise.all([
      query('SELECT * FROM countries'),
      query(
        `SELECT l.*, c.name AS country_name
         FROM leads l
         JOIN countries c ON c.id = l.country_id
         ${ownerWhere}`,
        ownerParams
      ),
      query(
        `SELECT m.*, l.company_name, c.name AS country_name
         FROM meetings m
         JOIN leads l ON l.id = m.lead_id
         JOIN countries c ON c.id = m.country_id
         ${ownerWhere}`,
        ownerParams
      ),
      query(
        `SELECT f.*, l.company_name, c.name AS country_name
         FROM follow_ups f
         JOIN leads l ON l.id = f.lead_id
         JOIN countries c ON c.id = l.country_id
         WHERE f.status = 'Pending'${ownerAnd}
         ORDER BY f.due_date ASC`,
        ownerParams
      ),
    ]);

    const scopeFilter = (row) =>
      countryScope === 'All' ||
      String(row.country_name || row.name).toLowerCase() === countryScope.toLowerCase();

    const scopedCountries = countriesRes.rows.filter(scopeFilter);
    if (countryScope !== 'All' && scopedCountries.length === 0) {
      throw new AppError(`Invalid country_scope "${countryScope}".`, 400);
    }

    const scopedLeads = leadsRes.rows.filter(scopeFilter);
    const scopedMeetings = meetingsRes.rows.filter(
      (m) => scopeFilter(m) && m.status !== 'Cancelled'
    );
    const scopedFollowUps = followUpsRes.rows.filter(scopeFilter);

    const newLeadsAdded = scopedLeads.filter((l) => {
      const created = toDateStr(l.created_at);
      return created >= meta.period_start && created <= meta.period_end;
    }).length;

    const qualifiedLeads = scopedLeads.filter(isLeadQualified).length;
    const totalRunningLeads = scopedLeads.length;
    // Campaign targets are company-wide, so a personal report has no target to compare with.
    const totalTargetLeads =
      reportOwnerId === 0
        ? scopedCountries.reduce((sum, c) => sum + Number(c.target_leads || 0), 0)
        : 0;
    const meetingsBooked = scopedMeetings.length;

    const autoPriorityOpportunities = scopedLeads
      .filter(
        (l) =>
          (l.priority === 'High' || l.lead_status === 'Interested' || l.lead_status === 'Qualified') &&
          l.lead_status !== 'Not Interested' &&
          l.lead_status !== 'Lost'
      )
      .slice(0, 10)
      .map(
        (l) =>
          `${l.company_name} (${l.country_name}) — ${l.lead_status}${l.product_requirement ? `: ${l.product_requirement}` : ''}`
      );

    const autoBlockers = scopedLeads
      .filter((l) => l.blocker_type && l.blocker_type !== 'none')
      .slice(0, 10)
      .map(
        (l) =>
          `${l.company_name} (${l.country_name}) — ${l.blocker_type.replace('_', ' ')}${l.blocker_notes ? `: ${l.blocker_notes}` : ''}`
      );

    const autoNextSteps = scopedFollowUps
      .slice(0, 10)
      .map(
        (f) =>
          `${f.company_name} (${f.country_name}): ${f.next_action} [Due ${toDateStr(f.due_date)} | Owner: ${f.owner_name}]`
      );

    const priorityOpportunities =
      req.body.priority_opportunities !== undefined
        ? parseArrayField(req.body.priority_opportunities)
        : autoPriorityOpportunities;
    const blockers =
      req.body.blockers !== undefined
        ? parseArrayField(req.body.blockers)
        : autoBlockers;
    const nextSteps =
      req.body.next_steps !== undefined
        ? parseArrayField(req.body.next_steps)
        : autoNextSteps;

    const assignedOwner = String(
      req.body.assigned_owner || req.user.full_name || ''
    ).trim();
    const dueDate = normalizeOptionalDate(req.body.due_date, 'due_date') || meta.report_date;
    const summaryNotes = String(req.body.summary_notes || '').trim();

    const result = await query(
      `INSERT INTO weekly_reports (
        report_date, report_day, country_scope, period_start, period_end,
        new_leads_added, qualified_leads, total_running_leads, total_target_leads,
        meetings_booked, priority_opportunities, blockers, next_steps,
        assigned_owner, due_date, summary_notes, generated_by, owner_id, is_demo
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18,FALSE
      )
      ON CONFLICT (report_date, country_scope, owner_id) DO UPDATE SET
        period_start = EXCLUDED.period_start,
        period_end = EXCLUDED.period_end,
        new_leads_added = EXCLUDED.new_leads_added,
        qualified_leads = EXCLUDED.qualified_leads,
        total_running_leads = EXCLUDED.total_running_leads,
        total_target_leads = EXCLUDED.total_target_leads,
        meetings_booked = EXCLUDED.meetings_booked,
        priority_opportunities = EXCLUDED.priority_opportunities,
        blockers = EXCLUDED.blockers,
        next_steps = EXCLUDED.next_steps,
        assigned_owner = EXCLUDED.assigned_owner,
        due_date = EXCLUDED.due_date,
        summary_notes = EXCLUDED.summary_notes,
        generated_by = EXCLUDED.generated_by,
        updated_at = NOW()
      RETURNING *`,
      [
        meta.report_date,
        meta.report_day,
        countryScope,
        meta.period_start,
        meta.period_end,
        newLeadsAdded,
        qualifiedLeads,
        totalRunningLeads,
        totalTargetLeads,
        meetingsBooked,
        JSON.stringify(priorityOpportunities),
        JSON.stringify(blockers),
        JSON.stringify(nextSteps),
        assignedOwner,
        dueDate,
        summaryNotes,
        req.user.id,
        reportOwnerId,
      ]
    );

    res.status(201).json({ report: result.rows[0] });
  })
);

router.put(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'report id');
    const cur = await loadReportOr404(req.user, id);

    const priorityOpportunities =
      req.body.priority_opportunities !== undefined
        ? parseArrayField(req.body.priority_opportunities)
        : cur.priority_opportunities;
    const blockers =
      req.body.blockers !== undefined
        ? parseArrayField(req.body.blockers)
        : cur.blockers;
    const nextSteps =
      req.body.next_steps !== undefined
        ? parseArrayField(req.body.next_steps)
        : cur.next_steps;

    const dueDate =
      req.body.due_date !== undefined
        ? normalizeOptionalDate(req.body.due_date, 'due_date')
        : toDateStr(cur.due_date);

    const result = await query(
      `UPDATE weekly_reports
       SET priority_opportunities = $1::jsonb,
           blockers = $2::jsonb,
           next_steps = $3::jsonb,
           assigned_owner = $4,
           due_date = $5,
           summary_notes = $6,
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        JSON.stringify(priorityOpportunities),
        JSON.stringify(blockers),
        JSON.stringify(nextSteps),
        req.body.assigned_owner !== undefined
          ? String(req.body.assigned_owner).trim()
          : cur.assigned_owner,
        dueDate,
        req.body.summary_notes !== undefined
          ? String(req.body.summary_notes).trim()
          : cur.summary_notes,
        id,
      ]
    );

    res.json({ report: result.rows[0] });
  })
);

router.get(
  '/:id/export',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'report id');
    const format = String(req.query.format || 'pdf').toLowerCase();

    const r = await loadReportOr404(req.user, id);
    const reportDateStr = toDateStr(r.report_date);
    const periodStartStr = toDateStr(r.period_start);
    const periodEndStr = toDateStr(r.period_end);
    const dueDateStr = toDateStr(r.due_date) || 'N/A';

    const opportunities = parseArrayField(r.priority_opportunities);
    const blockers = parseArrayField(r.blockers);
    const nextSteps = parseArrayField(r.next_steps);

    const targetPct =
      r.total_target_leads > 0
        ? `${Math.round((r.total_running_leads / r.total_target_leads) * 1000) / 10}%`
        : 'N/A';

    if (format === 'xlsx' || format === 'excel') {
      const wb = XLSX.utils.book_new();
      const summaryRows = [
        {
          Metric: 'Company',
          Value: 'Electronics Devices Worldwide Pvt. Ltd. - Sigma CapSeal',
        },
        { Metric: 'Report Date', Value: `${reportDateStr} (${r.report_day})` },
        { Metric: 'Country Scope', Value: r.country_scope },
        { Metric: 'Reporting Period', Value: `${periodStartStr} to ${periodEndStr}` },
        { Metric: 'New Leads Added', Value: r.new_leads_added },
        { Metric: 'Qualified Leads', Value: r.qualified_leads },
        {
          Metric: 'Total Running Leads vs Target',
          Value: `${r.total_running_leads} / ${r.total_target_leads} (${targetPct})`,
        },
        { Metric: 'Meetings Booked', Value: r.meetings_booked },
        { Metric: 'Assigned Owner', Value: r.assigned_owner || '' },
        { Metric: 'Due Date', Value: dueDateStr },
        { Metric: 'Summary Notes', Value: r.summary_notes || '' },
      ];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(summaryRows),
        'Report Summary'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          opportunities.length
            ? opportunities.map((item, idx) => ({ '#': idx + 1, 'Priority Opportunity': item }))
            : [{ '#': '-', 'Priority Opportunity': 'None recorded' }]
        ),
        'Priority Opportunities'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          blockers.length
            ? blockers.map((item, idx) => ({ '#': idx + 1, Blocker: item }))
            : [{ '#': '-', Blocker: 'None recorded' }]
        ),
        'Blockers'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          nextSteps.length
            ? nextSteps.map((item, idx) => ({
                '#': idx + 1,
                'Next Step': item,
                'Assigned Owner': r.assigned_owner || '',
                'Due Date': dueDateStr,
              }))
            : [{ '#': '-', 'Next Step': 'None recorded' }]
        ),
        'Next Steps'
      );

      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="sigma-capseal-${r.report_day.toLowerCase()}-report-${reportDateStr}.xlsx"`
      );
      return res.send(buffer);
    }

    // PDF Export via pdfkit
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sigma-capseal-${r.report_day.toLowerCase()}-report-${reportDateStr}.pdf"`
    );

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 92).fill('#0F172A');
    doc
      .fillColor('#FFFFFF')
      .fontSize(16)
      .font('Helvetica-Bold')
      .text('Electronics Devices Worldwide Pvt. Ltd. — Sigma CapSeal', 48, 24);
    doc
      .fillColor('#CBD5E1')
      .fontSize(11)
      .font('Helvetica')
      .text(
        `Trade Show Lead Generation Report • ${r.report_day} (${reportDateStr}) • Scope: ${r.country_scope}`,
        48,
        48
      );
    doc
      .fontSize(9)
      .text(
        `Period: ${periodStartStr} to ${periodEndStr}   |   Owner: ${r.assigned_owner || 'Unassigned'}   |   Due: ${dueDateStr}`,
        48,
        66
      );

    doc.moveDown(3);
    doc.y = 112;

    // Metrics Strip
    doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text('Pipeline Metrics');
    doc.moveDown(0.4);
    const metrics = [
      ['New Leads Added', String(r.new_leads_added)],
      ['Qualified Leads', String(r.qualified_leads)],
      [
        'Total Running vs Target',
        `${r.total_running_leads} / ${r.total_target_leads} (${targetPct})`,
      ],
      ['Meetings Booked', String(r.meetings_booked)],
    ];

    doc.fontSize(10).font('Helvetica');
    for (const [label, val] of metrics) {
      doc
        .fillColor('#334155')
        .font('Helvetica-Bold')
        .text(`${label}: `, { continued: true })
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(val);
    }

    const writeSection = (title, items) => {
      doc.moveDown(1);
      doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text(title);
      doc.moveDown(0.3);
      doc.fontSize(10).font('Helvetica').fillColor('#1E293B');
      if (items.length === 0) {
        doc.fillColor('#64748B').text('• None recorded');
      } else {
        items.forEach((item, idx) => {
          doc.text(`${idx + 1}. ${item}`, { indent: 8 });
        });
      }
    };

    writeSection('Priority Opportunities', opportunities);
    writeSection('Blockers', blockers);
    writeSection('Next Steps', nextSteps);

    if (r.summary_notes) {
      doc.moveDown(1);
      doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text('Executive Notes');
      doc.moveDown(0.3);
      doc.fontSize(10).font('Helvetica').fillColor('#1E293B').text(r.summary_notes);
    }

    doc.end();
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'report id');
    await loadReportOr404(req.user, id);
    const result = await query(
      'DELETE FROM weekly_reports WHERE id = $1 RETURNING id',
      [id]
    );
    if (result.rowCount === 0) {
      throw new AppError('Report not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

export default router;