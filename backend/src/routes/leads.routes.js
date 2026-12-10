import express from 'express';
import multer from 'multer';
import XLSX from 'xlsx';
import { query, withTransaction } from '../config/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  addOwnerFilter,
  canManageLeads,
  getAccessibleLead,
  getOwnerScope,
  isAdmin,
  resolveAssignee,
} from '../utils/access.js';
import {
  BLOCKER_TYPES,
  LEAD_STATUSES,
  PRIORITIES,
  normalizeOptionalDate,
  parsePositiveInt,
  requireFields,
  validateEmailOptional,
  validateEnum,
} from '../utils/validators.js';

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const SORT_COLUMN_MAP = {
  company_name: 'l.company_name',
  country: 'c.name',
  contact_person: 'l.contact_person',
  lead_status: 'l.lead_status',
  priority: "CASE l.priority WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END",
  outreach_date: 'l.outreach_date',
  next_follow_up_date: 'l.next_follow_up_date',
  assigned_owner: 'l.assigned_owner',
  created_at: 'l.created_at',
  updated_at: 'l.updated_at',
};

async function resolveCountry(clientOrQuery, countryVal, countryIdVal) {
  if (countryIdVal) {
    const r = await clientOrQuery('SELECT id, name, code FROM countries WHERE id = $1', [
      parsePositiveInt(countryIdVal, 'country_id'),
    ]);
    if (r.rowCount === 0) throw new AppError('Country not found.', 400);
    return r.rows[0];
  }
  if (!countryVal) {
    throw new AppError('Country is required.', 400);
  }
  const r = await clientOrQuery(
    'SELECT id, name, code FROM countries WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($1)',
    [String(countryVal).trim()]
  );
  if (r.rowCount === 0) {
    throw new AppError(
      `Invalid country "${countryVal}". Supported countries: USA, Vietnam, Philippines.`,
      400
    );
  }
  return r.rows[0];
}

async function upsertCompany(client, { companyName, website, countryId, isDecisionMaker, isDemo }) {
  const existing = await client.query(
    'SELECT id FROM companies WHERE LOWER(name) = LOWER($1) AND country_id = $2',
    [companyName, countryId]
  );
  if (existing.rowCount > 0) {
    return existing.rows[0].id;
  }
  const inserted = await client.query(
    `INSERT INTO companies (name, website, country_id, target_status, decision_maker_count, is_demo)
     VALUES ($1, $2, $3, 'In Outreach', $4, $5)
     RETURNING id`,
    [companyName, website || '', countryId, isDecisionMaker ? 1 : 0, Boolean(isDemo)]
  );
  return inserted.rows[0].id;
}

function buildLeadFilterSql(q, ownerId = null) {
  const conditions = [];
  const params = [];

  // SECURITY: salesperson scope. ownerId is computed by getOwnerScope(req) from the JWT user.
  addOwnerFilter(ownerId, params, conditions);

  if (q.search && String(q.search).trim() !== '') {
    params.push(`%${String(q.search).trim()}%`);
    const idx = params.length;
    conditions.push(
      `(l.company_name ILIKE $${idx} OR l.contact_person ILIKE $${idx} OR l.email ILIKE $${idx} OR l.product_requirement ILIKE $${idx} OR l.assigned_owner ILIKE $${idx} OR l.designation ILIKE $${idx})`
    );
  }

  if (q.country && q.country !== 'All') {
    params.push(String(q.country).trim());
    conditions.push(`LOWER(c.name) = LOWER($${params.length})`);
  }

  if (q.status && q.status !== 'All') {
    params.push(String(q.status).trim());
    conditions.push(`l.lead_status = $${params.length}`);
  }

  if (q.priority && q.priority !== 'All') {
    params.push(String(q.priority).trim());
    conditions.push(`l.priority = $${params.length}`);
  }

  if (q.blocker_type && q.blocker_type !== 'All') {
    params.push(String(q.blocker_type).trim());
    conditions.push(`l.blocker_type = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

/** When a lead moves to another salesperson, their pending follow-ups and open meetings move too. */
async function syncOpenWorkToOwner(client, leadId, owner) {
  await client.query(
    `UPDATE follow_ups SET owner_id = $1, owner_name = $2, updated_at = NOW()
     WHERE lead_id = $3 AND status = 'Pending'`,
    [owner.id, owner.name, leadId]
  );
  await client.query(
    `UPDATE meetings SET owner_id = $1, owner_name = $2, updated_at = NOW()
     WHERE lead_id = $3 AND status NOT IN ('Completed', 'Cancelled')`,
    [owner.id, owner.name, leadId]
  );
}

function computeQualifiedFlag(leadStatus, explicitQualified) {
  if (leadStatus === 'Not Interested' || leadStatus === 'Lost') {
    return false;
  }
  if (leadStatus === 'Qualified' || leadStatus === 'Won') {
    return true;
  }
  return Boolean(explicitQualified);
}

router.get(
  '/export',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const { whereClause, params } = buildLeadFilterSql(req.query, getOwnerScope(req));

    const result = await query(
      `SELECT l.*, c.name AS country_name
       FROM leads l
       JOIN countries c ON c.id = l.country_id
       ${whereClause}
       ORDER BY l.created_at DESC`,
      params
    );

    const rows = result.rows.map((l) => ({
      'Company Name': l.company_name,
      Website: l.website || '',
      Country: l.country_name,
      'Contact Person': l.contact_person,
      Designation: l.designation || '',
      Email: l.email || '',
      Phone: l.phone || '',
      'Product Requirement': l.product_requirement || '',
      'Lead Source': l.lead_source || '',
      'Outreach Date': l.outreach_date ? String(l.outreach_date).slice(0, 10) : '',
      'Last Response': l.last_response || '',
      'Lead Status': l.lead_status,
      Qualified: l.is_qualified ? 'Yes' : 'No',
      Priority: l.priority,
      'Assigned Owner': l.assigned_owner || '',
      'Next Action': l.next_action || '',
      'Next Follow-up Date': l.next_follow_up_date
        ? String(l.next_follow_up_date).slice(0, 10)
        : '',
      Blocker: l.blocker_type !== 'none' ? l.blocker_type : '',
      'Demo Record': l.is_demo ? 'Yes' : 'No',
    }));

    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0
        ? rows
        : [
            {
              'Company Name': '',
              Website: '',
              Country: '',
              'Contact Person': '',
              Designation: '',
              Email: '',
              Phone: '',
              'Product Requirement': '',
              'Lead Source': '',
              'Outreach Date': '',
              'Last Response': '',
              'Lead Status': '',
              Priority: '',
              'Assigned Owner': '',
              'Next Action': '',
              'Next Follow-up Date': '',
            },
          ]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sigma-capseal-leads.csv"');
      return res.send(csv);
    }

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="sigma-capseal-leads.xlsx"');
    return res.send(buffer);
  })
);

router.get(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const sortBy = SORT_COLUMN_MAP[req.query.sortBy] || 'l.created_at';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const { whereClause, params } = buildLeadFilterSql(req.query, getOwnerScope(req));

    const countRes = await query(
      `SELECT COUNT(*)::int AS total
       FROM leads l
       JOIN countries c ON c.id = l.country_id
       ${whereClause}`,
      params
    );
    const total = countRes.rows[0].total;

    const dataParams = [...params, limit, offset];
    const leadsRes = await query(
      `SELECT l.*, c.name AS country_name, c.code AS country_code
       FROM leads l
       JOIN countries c ON c.id = l.country_id
       ${whereClause}
       ORDER BY ${sortBy} ${sortDir}, l.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      dataParams
    );

    res.json({
      leads: leadsRes.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  })
);

router.get(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'lead id');
    // SECURITY: a salesperson asking for someone else's lead gets a plain 404.
    await getAccessibleLead(req.user, id);
    const leadRes = await query(
      `SELECT l.*, c.name AS country_name, c.code AS country_code
       FROM leads l
       JOIN countries c ON c.id = l.country_id
       WHERE l.id = $1`,
      [id]
    );
    if (leadRes.rowCount === 0) {
      throw new AppError('Lead not found.', 404);
    }

    const [outreachRes, meetingsRes, followUpsRes] = await Promise.all([
      query(
        'SELECT * FROM outreach_activities WHERE lead_id = $1 ORDER BY activity_date DESC, id DESC',
        [id]
      ),
      query('SELECT * FROM meetings WHERE lead_id = $1 ORDER BY scheduled_at ASC', [id]),
      query('SELECT * FROM follow_ups WHERE lead_id = $1 ORDER BY due_date ASC', [id]),
    ]);

    res.json({
      lead: leadRes.rows[0],
      outreachActivities: outreachRes.rows,
      meetings: meetingsRes.rows,
      followUps: followUpsRes.rows,
    });
  })
);

router.post(
  '/',
  authenticateToken,
  asyncHandler(async (req, res) => {
    if (!canManageLeads(req.user)) {
      throw new AppError(
        'You are not authorized to add leads. Please ask your Admin to assign leads to you.',
        403
      );
    }
    requireFields(req.body, ['company_name', 'contact_person']);
    const status = req.body.lead_status || 'New';
    const priority = req.body.priority || 'Medium';
    const blockerType = req.body.blocker_type || 'none';

    validateEnum(status, LEAD_STATUSES, 'lead_status');
    validateEnum(priority, PRIORITIES, 'priority');
    validateEnum(blockerType, BLOCKER_TYPES, 'blocker_type');

    const email = validateEmailOptional(req.body.email);
    const outreachDate = normalizeOptionalDate(req.body.outreach_date, 'outreach_date');
    const lastResponseDate = normalizeOptionalDate(
      req.body.last_response_date,
      'last_response_date'
    );
    const nextFollowUpDate = normalizeOptionalDate(
      req.body.next_follow_up_date,
      'next_follow_up_date'
    );

    const created = await withTransaction(async (client) => {
      const country = await resolveCountry(
        client.query.bind(client),
        req.body.country,
        req.body.country_id
      );
      const companyName = String(req.body.company_name).trim();
      const website = String(req.body.website || '').trim();
      const isDecisionMaker =
        req.body.is_decision_maker !== undefined ? Boolean(req.body.is_decision_maker) : true;
      const isDemo = Boolean(req.body.is_demo);

      const companyId = await upsertCompany(client, {
        companyName,
        website,
        countryId: country.id,
        isDecisionMaker,
        isDemo,
      });

      const isQualified = computeQualifiedFlag(status, req.body.is_qualified);

      // SECURITY: a salesperson can only create leads for THEMSELVES.
      // Only an Admin may pick another owner; the owner name always comes from the users table.
      let owner = { id: req.user.id, name: req.user.full_name };
      if (isAdmin(req.user)) {
        const picked = await resolveAssignee(client.query.bind(client), {
          assignedOwnerId: req.body.assigned_owner_id,
          assignedOwnerText: req.body.assigned_owner,
        });
        if (picked) owner = picked;
      }

      const insertRes = await client.query(
        `INSERT INTO leads (
          company_id, company_name, website, country_id, contact_person, designation,
          email, phone, product_requirement, lead_source, outreach_date, last_response,
          last_response_date, lead_status, is_qualified, is_decision_maker, priority,
          assigned_owner_id, assigned_owner, next_action, next_follow_up_date,
          blocker_type, blocker_notes, is_demo, created_by
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25
        ) RETURNING *`,
        [
          companyId,
          companyName,
          website,
          country.id,
          String(req.body.contact_person).trim(),
          String(req.body.designation || '').trim(),
          email,
          String(req.body.phone || '').trim(),
          String(req.body.product_requirement || '').trim(),
          String(req.body.lead_source || '').trim(),
          outreachDate,
          String(req.body.last_response || '').trim(),
          lastResponseDate,
          status,
          isQualified,
          isDecisionMaker,
          priority,
          owner.id,
          owner.name,
          String(req.body.next_action || '').trim(),
          nextFollowUpDate,
          blockerType,
          String(req.body.blocker_notes || '').trim(),
          isDemo,
          req.user.id,
        ]
      );

      const lead = insertRes.rows[0];

      if (nextFollowUpDate && lead.next_action) {
        await client.query(
          `INSERT INTO follow_ups (lead_id, next_action, due_date, status, priority, owner_id, owner_name, is_demo)
           VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7)`,
          [
            lead.id,
            lead.next_action,
            nextFollowUpDate,
            priority,
            lead.assigned_owner_id,
            lead.assigned_owner,
            isDemo,
          ]
        );
      }

      return { ...lead, country_name: country.name, country_code: country.code };
    });

    res.status(201).json({ lead: created });
  })
);

router.put(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'lead id');
    // SECURITY: a salesperson can only edit leads assigned to them (others -> 404).
    const cur = await getAccessibleLead(req.user, id);

    const status = req.body.lead_status || cur.lead_status;
    const priority = req.body.priority || cur.priority;
    const blockerType =
      req.body.blocker_type !== undefined ? req.body.blocker_type : cur.blocker_type;

    validateEnum(status, LEAD_STATUSES, 'lead_status');
    validateEnum(priority, PRIORITIES, 'priority');
    validateEnum(blockerType, BLOCKER_TYPES, 'blocker_type');

    const email =
      req.body.email !== undefined ? validateEmailOptional(req.body.email) : cur.email;
    const outreachDate =
      req.body.outreach_date !== undefined
        ? normalizeOptionalDate(req.body.outreach_date, 'outreach_date')
        : cur.outreach_date;
    const lastResponseDate =
      req.body.last_response_date !== undefined
        ? normalizeOptionalDate(req.body.last_response_date, 'last_response_date')
        : cur.last_response_date;
    const nextFollowUpDate =
      req.body.next_follow_up_date !== undefined
        ? normalizeOptionalDate(req.body.next_follow_up_date, 'next_follow_up_date')
        : cur.next_follow_up_date;

    const updated = await withTransaction(async (client) => {
      const country =
        req.body.country || req.body.country_id
          ? await resolveCountry(
              client.query.bind(client),
              req.body.country,
              req.body.country_id
            )
          : (
              await client.query('SELECT id, name, code FROM countries WHERE id = $1', [
                cur.country_id,
              ])
            ).rows[0];

      const companyName =
        req.body.company_name !== undefined
          ? String(req.body.company_name).trim()
          : cur.company_name;
      const website =
        req.body.website !== undefined ? String(req.body.website).trim() : cur.website;
      const isDecisionMaker =
        req.body.is_decision_maker !== undefined
          ? Boolean(req.body.is_decision_maker)
          : cur.is_decision_maker;

      const companyId = await upsertCompany(client, {
        companyName,
        website,
        countryId: country.id,
        isDecisionMaker,
        isDemo: cur.is_demo,
      });

      const isQualified = computeQualifiedFlag(
        status,
        req.body.is_qualified !== undefined ? req.body.is_qualified : cur.is_qualified
      );

      // SECURITY: only an Admin can change who owns a lead. Salespersons keep the current owner.
      let owner = { id: cur.assigned_owner_id, name: cur.assigned_owner };
      if (isAdmin(req.user)) {
        const picked = await resolveAssignee(client.query.bind(client), {
          assignedOwnerId: req.body.assigned_owner_id,
          assignedOwnerText: undefined,
        });
        if (picked) owner = picked;
      }

      const updateRes = await client.query(
        `UPDATE leads
         SET company_id = $1,
             company_name = $2,
             website = $3,
             country_id = $4,
             contact_person = $5,
             designation = $6,
             email = $7,
             phone = $8,
             product_requirement = $9,
             lead_source = $10,
             outreach_date = $11,
             last_response = $12,
             last_response_date = $13,
             lead_status = $14,
             is_qualified = $15,
             is_decision_maker = $16,
             priority = $17,
             assigned_owner_id = $18,
             assigned_owner = $19,
             next_action = $20,
             next_follow_up_date = $21,
             blocker_type = $22,
             blocker_notes = $23,
             updated_at = NOW()
         WHERE id = $24
         RETURNING *`,
        [
          companyId,
          companyName,
          website,
          country.id,
          req.body.contact_person !== undefined
            ? String(req.body.contact_person).trim()
            : cur.contact_person,
          req.body.designation !== undefined
            ? String(req.body.designation).trim()
            : cur.designation,
          email,
          req.body.phone !== undefined ? String(req.body.phone).trim() : cur.phone,
          req.body.product_requirement !== undefined
            ? String(req.body.product_requirement).trim()
            : cur.product_requirement,
          req.body.lead_source !== undefined
            ? String(req.body.lead_source).trim()
            : cur.lead_source,
          outreachDate,
          req.body.last_response !== undefined
            ? String(req.body.last_response).trim()
            : cur.last_response,
          lastResponseDate,
          status,
          isQualified,
          isDecisionMaker,
          priority,
          owner.id,
          owner.name,
          req.body.next_action !== undefined
            ? String(req.body.next_action).trim()
            : cur.next_action,
          nextFollowUpDate,
          blockerType,
          req.body.blocker_notes !== undefined
            ? String(req.body.blocker_notes).trim()
            : cur.blocker_notes,
          id,
        ]
      );

      if (owner.id !== cur.assigned_owner_id) {
        await syncOpenWorkToOwner(client, id, owner);
      }

      return {
        ...updateRes.rows[0],
        country_name: country.name,
        country_code: country.code,
      };
    });

    res.json({ lead: updated });
  })
);

router.patch(
  '/:id/status',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'lead id');
    requireFields(req.body, ['lead_status']);
    validateEnum(req.body.lead_status, LEAD_STATUSES, 'lead_status');

    // SECURITY: ownership check (salesperson -> only own leads)
    const cur = await getAccessibleLead(req.user, id);
    const newStatus = req.body.lead_status;
    const isQualified = computeQualifiedFlag(
      newStatus,
      req.body.is_qualified !== undefined ? req.body.is_qualified : cur.is_qualified
    );

    const updated = await withTransaction(async (client) => {
      const resUpdate = await client.query(
        `UPDATE leads
         SET lead_status = $1, is_qualified = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [newStatus, isQualified, id]
      );

      await client.query(
        `INSERT INTO outreach_activities (lead_id, activity_type, description, owner_id, owner_name, is_demo)
         VALUES ($1, 'Follow-up', $2, $3, $4, $5)`,
        [
          id,
          `Lead status changed from "${cur.lead_status}" to "${newStatus}".`,
          req.user.id,
          req.user.full_name,
          cur.is_demo,
        ]
      );

      return resUpdate.rows[0];
    });

    res.json({ lead: updated });
  })
);

// ADMIN ONLY: assign / re-assign (or un-assign with null) a lead to a salesperson.
router.patch(
  '/:id/assign',
  authenticateToken,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'lead id');
    if (req.body.assigned_owner_id === undefined) {
      throw new AppError('assigned_owner_id is required (use null to un-assign).', 400);
    }

    const updated = await withTransaction(async (client) => {
      const cur = await getAccessibleLead(req.user, id, client.query.bind(client));
      const owner = await resolveAssignee(client.query.bind(client), {
        assignedOwnerId: req.body.assigned_owner_id,
      });
      const result = await client.query(
        `UPDATE leads SET assigned_owner_id = $1, assigned_owner = $2, updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [owner.id, owner.name, id]
      );
      await syncOpenWorkToOwner(client, id, owner);
      await client.query(
        `INSERT INTO outreach_activities (lead_id, activity_type, description, owner_id, owner_name, is_demo)
         VALUES ($1, 'Follow-up', $2, $3, $4, $5)`,
        [
          id,
          owner.id
            ? `Lead assigned to ${owner.name}${cur.assigned_owner ? ` (previously ${cur.assigned_owner})` : ''}.`
            : 'Lead was un-assigned.',
          req.user.id,
          req.user.full_name,
          cur.is_demo,
        ]
      );
      return result.rows[0];
    });

    res.json({ lead: updated });
  })
);

router.delete(
  '/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'lead id');
    // SECURITY: Admin, or a salesperson that Admin explicitly authorised - and only for their own leads.
    if (!canManageLeads(req.user)) {
      throw new AppError('You are not authorized to delete leads. Please contact your Admin.', 403);
    }
    await getAccessibleLead(req.user, id);
    const result = await query('DELETE FROM leads WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      throw new AppError('Lead not found.', 404);
    }
    res.json({ deletedId: id });
  })
);

function pickField(row, keys) {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return String(row[key]).trim();
    }
  }
  return '';
}

function normalizeImportedDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  try {
    return normalizeOptionalDate(val, 'imported date');
  } catch {
    return null;
  }
}

router.post(
  '/import',
  authenticateToken,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!canManageLeads(req.user)) {
      throw new AppError('You are not authorized to import leads. Please contact your Admin.', 403);
    }
    if (!req.file) {
      throw new AppError('Please upload an Excel (.xlsx/.xls) or CSV file.', 400);
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      throw new AppError('The uploaded spreadsheet contains no sheets.', 400);
    }

    const rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheetName], { defval: '' });
    if (rows.length === 0) {
      throw new AppError('The uploaded file has no data rows.', 400);
    }

    const countriesRes = await query('SELECT id, name, code FROM countries');
    const countryLookup = new Map();
    for (const c of countriesRes.rows) {
      countryLookup.set(c.name.toLowerCase(), c);
      countryLookup.set(c.code.toLowerCase(), c);
    }

    let importedCount = 0;
    const errors = [];

    // Admin imports may name an owner (by full name or email). Salesperson imports always belong to the importer.
    const activeUsersRes = isAdmin(req.user)
      ? await query('SELECT id, full_name, email FROM users WHERE is_active = TRUE')
      : { rows: [] };
    const userLookup = new Map();
    for (const u of activeUsersRes.rows) {
      userLookup.set(u.full_name.toLowerCase(), u);
      userLookup.set(u.email.toLowerCase(), u);
    }

    await withTransaction(async (client) => {
      for (let i = 0; i < rows.length; i += 1) {
        const raw = rows[i];
        const rowNum = i + 2;

        // Normalize keys case-insensitively
        const norm = {};
        for (const [k, v] of Object.entries(raw)) {
          norm[String(k).trim().toLowerCase()] = v;
        }

        const companyName = pickField(norm, ['company name', 'company_name', 'company']);
        const contactPerson = pickField(norm, [
          'contact person',
          'contact_person',
          'contact',
          'name',
        ]);
        const countryRaw = pickField(norm, ['country', 'country_name']);

        if (!companyName || !contactPerson || !countryRaw) {
          errors.push({
            row: rowNum,
            error: 'Missing required Company Name, Contact Person, or Country.',
          });
          continue;
        }

        const country = countryLookup.get(countryRaw.toLowerCase());
        if (!country) {
          errors.push({
            row: rowNum,
            error: `Unsupported country "${countryRaw}". Expected USA, Vietnam, or Philippines.`,
          });
          continue;
        }

        const rawStatus = pickField(norm, ['lead status', 'lead_status', 'status']) || 'New';
        const status = LEAD_STATUSES.includes(rawStatus) ? rawStatus : 'New';

        const rawPriority = pickField(norm, ['priority']) || 'Medium';
        const priority = PRIORITIES.includes(rawPriority) ? rawPriority : 'Medium';

        const website = pickField(norm, ['website', 'url']);
        const designation = pickField(norm, ['designation', 'title', 'role']);
        const email = pickField(norm, ['email', 'email address']);
        const phone = pickField(norm, ['phone', 'phone number', 'mobile']);
        const productRequirement = pickField(norm, [
          'product requirement',
          'product_requirement',
          'requirement',
        ]);
        const leadSource = pickField(norm, ['lead source', 'lead_source', 'source']);
        const outreachDate = normalizeImportedDate(
          norm['outreach date'] ?? norm.outreach_date
        );
        const lastResponse = pickField(norm, ['last response', 'last_response']);
        const ownerText = pickField(norm, ['assigned owner', 'assigned_owner', 'owner']);
        const matchedOwner = ownerText ? userLookup.get(ownerText.toLowerCase()) : null;
        const ownerId = matchedOwner ? matchedOwner.id : req.user.id;
        const assignedOwner = matchedOwner ? matchedOwner.full_name : req.user.full_name;
        const nextAction = pickField(norm, ['next action', 'next_action']);
        const nextFollowUpDate = normalizeImportedDate(
          norm['next follow-up date'] ??
            norm['next follow up date'] ??
            norm.next_follow_up_date
        );

        const companyId = await upsertCompany(client, {
          companyName,
          website,
          countryId: country.id,
          isDecisionMaker: true,
          isDemo: false,
        });

        const isQualified = computeQualifiedFlag(status, false);

        const inserted = await client.query(
          `INSERT INTO leads (
            company_id, company_name, website, country_id, contact_person, designation,
            email, phone, product_requirement, lead_source, outreach_date, last_response,
            lead_status, is_qualified, is_decision_maker, priority, assigned_owner_id,
            assigned_owner, next_action, next_follow_up_date, blocker_type, is_demo, created_by
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,$15,$16,$17,$18,$19,'none',FALSE,$20
          ) RETURNING id`,
          [
            companyId,
            companyName,
            website,
            country.id,
            contactPerson,
            designation,
            email,
            phone,
            productRequirement,
            leadSource,
            outreachDate,
            lastResponse,
            status,
            isQualified,
            priority,
            ownerId,
            assignedOwner,
            nextAction,
            nextFollowUpDate,
            req.user.id,
          ]
        );

        if (nextFollowUpDate && nextAction) {
          await client.query(
            `INSERT INTO follow_ups (lead_id, next_action, due_date, status, priority, owner_id, owner_name, is_demo)
             VALUES ($1, $2, $3, 'Pending', $4, $5, $6, FALSE)`,
            [
              inserted.rows[0].id,
              nextAction,
              nextFollowUpDate,
              priority,
              ownerId,
              assignedOwner,
            ]
          );
        }

        importedCount += 1;
      }
    });

    res.status(201).json({
      importedCount,
      skippedCount: errors.length,
      errors,
    });
  })
);

export default router;