import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { newDb } from 'pg-mem';
import XLSX from 'xlsx';
import { setPool } from '../src/config/db.js';
import { initSchemaAndCountries } from '../src/db/init.js';
import { createOrPromoteAdmin } from '../src/db/createAdmin.js';
import { seedDemoData } from '../src/db/seedDemo.js';
import { createApp } from '../src/app.js';

let server;
let baseUrl;
let authToken;

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (authToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.json);
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = Buffer.from(await res.arrayBuffer());
  }
  return { status: res.status, headers: res.headers, data };
}

describe('Sigma CapSeal Trade Show Dashboard API', () => {
  before(async () => {
    const mem = newDb({ autoCreateForeignKeyIndices: true });
    const { Pool } = mem.adapters.createPg();
    const pool = new Pool();
    setPool(pool);

    await initSchemaAndCountries(pool);

    // Admin accounts can no longer be created through public registration.
    await createOrPromoteAdmin(
      {
        fullName: 'Rohan Kulkarni',
        email: 'rohan@edw-sigmacapseal.com',
        password: 'Password123',
      },
      pool
    );

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers a public user as Salesperson only, and authenticates an Admin with JWT', async () => {
    // Trying to self-register as admin must NOT work: role is forced to "sales".
    const reg = await api('/api/auth/register', {
      method: 'POST',
      json: {
        full_name: 'Public Signup',
        email: 'signup@edw-sigmacapseal.com',
        password: 'Password123',
        role: 'admin',
        can_manage_leads: true,
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.role, 'sales');
    assert.equal(reg.data.user.can_manage_leads, false);

    const login = await api('/api/auth/login', {
      method: 'POST',
      json: { email: 'rohan@edw-sigmacapseal.com', password: 'Password123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.role, 'admin');
    authToken = login.data.token;

    const me = await api('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.user.full_name, 'Rohan Kulkarni');
  });

  it('rejects unauthenticated requests', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard/overview`);
    assert.equal(res.status, 401);
  });

  it('initializes USA, Vietnam, Philippines and updates country targets', async () => {
    const listRes = await api('/api/countries');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.countries.length, 3);
    const names = listRes.data.countries.map((c) => c.name);
    assert.deepEqual(names, ['USA', 'Vietnam', 'Philippines']);

    const usa = listRes.data.countries.find((c) => c.name === 'USA');
    const upd = await api(`/api/countries/${usa.id}/targets`, {
      method: 'PUT',
      json: {
        target_companies: 40,
        target_decision_makers: 60,
        target_leads: 50,
        target_qualified_leads: 20,
        target_meetings: 12,
      },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.country.target_leads, 50);
  });

  it('creates, searches, updates status, logs outreach, books meeting, and tracks follow-ups', async () => {
    // 1. Create Lead
    const createRes = await api('/api/leads', {
      method: 'POST',
      json: {
        company_name: 'Apex Packaging Corp',
        website: 'https://apexpackaging.example.com',
        country: 'USA',
        contact_person: 'Laura Vance',
        designation: 'Director of Operations',
        email: 'lvance@apexpackaging.example.com',
        phone: '+1-555-0101',
        product_requirement: 'Sigma CapSeal 150 BPM Air-Cooled Sealer',
        lead_source: 'PACK EXPO Pre-Show',
        outreach_date: '2026-12-01',
        lead_status: 'Interested',
        priority: 'High',
        assigned_owner: 'Rohan Kulkarni',
        next_action: 'Send voltage & coil sizing spec sheet',
        next_follow_up_date: '2026-12-05',
      },
    });
    assert.equal(createRes.status, 201);
    const leadId = createRes.data.lead.id;
    assert.equal(createRes.data.lead.is_qualified, false);

    // 2. Update status to Qualified
    const statusRes = await api(`/api/leads/${leadId}/status`, {
      method: 'PATCH',
      json: { lead_status: 'Qualified' },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.lead.lead_status, 'Qualified');
    assert.equal(statusRes.data.lead.is_qualified, true);

    // 3. Log outreach activity
    const outreachRes = await api('/api/outreach', {
      method: 'POST',
      json: {
        lead_id: leadId,
        activity_type: 'WhatsApp',
        description: 'Sent brochure PDF and video demo link on WhatsApp.',
      },
    });
    assert.equal(outreachRes.status, 201);

    // 4. Book meeting (Pending Confirmation)
    const meetingRes = await api('/api/meetings', {
      method: 'POST',
      json: {
        lead_id: leadId,
        title: 'Sigma CapSeal Live Demo',
        scheduled_at: '2026-12-15T15:00:00Z',
        status: 'Pending Confirmation',
        meeting_mode: 'Trade Show Booth',
        location_or_link: 'Booth A-12',
      },
    });
    assert.equal(meetingRes.status, 201);

    // 5. Check overview keeps Qualified Leads separate from Total Leads and handles Not Interested/Lost properly
    const lostRes = await api('/api/leads', {
      method: 'POST',
      json: {
        company_name: 'Closed Lost Test Co',
        country: 'Vietnam',
        contact_person: 'Test Contact',
        lead_status: 'Lost',
        priority: 'Low',
      },
    });
    assert.equal(lostRes.status, 201);
    assert.equal(lostRes.data.lead.is_qualified, false);

    const overview = await api('/api/dashboard/overview');
    assert.equal(overview.status, 200);
    assert.equal(overview.data.kpis.totalLeads, 2);
    assert.equal(overview.data.kpis.qualifiedLeads, 1);
    assert.equal(overview.data.kpis.meetingsBooked, 1);
    assert.ok(overview.data.kpis.overdueFollowUps >= 1);

    // 6. Check Follow-ups categorization
    const followUps = await api('/api/followups');
    assert.equal(followUps.status, 200);
    assert.equal(followUps.data.overdue.length, 1);

    // 7. Check Opportunities & Blockers
    const oppRes = await api('/api/dashboard/opportunities-blockers');
    assert.equal(oppRes.status, 200);
    assert.equal(oppRes.data.highPriorityCompanies.length, 1);
    assert.equal(oppRes.data.meetingsPendingConfirmation.length, 1);
  });

  it('imports leads from Excel/CSV and exports leads to Excel/CSV', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      {
        'Company Name': 'Manila ChemPack Ltd',
        Website: 'https://manilachempack.example.ph',
        Country: 'Philippines',
        'Contact Person': 'Jose Cruz',
        Designation: 'Plant Head',
        Email: 'jose@manilachempack.example.ph',
        Phone: '+63-2-555-0100',
        'Product Requirement': 'Conveyor Induction Sealer',
        'Lead Source': 'ProPak Philippines',
        'Outreach Date': '2026-12-03',
        'Last Response': 'Asked for price list',
        'Lead Status': 'Responded',
        Priority: 'High',
        'Assigned Owner': 'Rohan Kulkarni',
        'Next Action': 'Send price list',
        'Next Follow-up Date': '2026-12-10',
      },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const formData = new FormData();
    formData.append(
      'file',
      new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'leads.xlsx'
    );

    const importRes = await fetch(`${baseUrl}/api/leads/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
      body: formData,
    });
    assert.equal(importRes.status, 201);
    const importJson = await importRes.json();
    assert.equal(importJson.importedCount, 1);

    const exportXlsx = await api('/api/leads/export?format=xlsx');
    assert.equal(exportXlsx.status, 200);
    assert.ok(exportXlsx.data.length > 100);

    const exportCsv = await api('/api/leads/export?format=csv');
    assert.equal(exportCsv.status, 200);
    assert.ok(exportCsv.data.toString('utf8').includes('Manila ChemPack Ltd'));
  });

  it('enforces Monday/Thursday dates and generates + exports PDF & Excel reports', async () => {
    // 2026-12-07 is a Monday; 2026-12-08 is a Tuesday (should reject)
    const badReport = await api('/api/reports/generate', {
      method: 'POST',
      json: { report_date: '2026-12-08', country_scope: 'All' },
    });
    assert.equal(badReport.status, 400);

    const monReport = await api('/api/reports/generate', {
      method: 'POST',
      json: {
        report_date: '2026-12-07',
        country_scope: 'All',
        assigned_owner: 'Rohan Kulkarni',
        due_date: '2026-12-10',
        summary_notes: 'Monday pipeline sync completed.',
      },
    });
    assert.equal(monReport.status, 201);
    assert.equal(monReport.data.report.report_day, 'Monday');
    const reportId = monReport.data.report.id;

    const pdfRes = await api(`/api/reports/${reportId}/export?format=pdf`);
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.data.toString('utf8', 0, 5).startsWith('%PDF'));

    const xlsxRes = await api(`/api/reports/${reportId}/export?format=xlsx`);
    assert.equal(xlsxRes.status, 200);
    assert.ok(xlsxRes.data.length > 100);
  });

  // Demo routes are intentionally disabled in app.js, so this legacy test is skipped.
  it.skip('loads and clears clearly labelled demo data without touching real leads', async () => {
    const seedRes = await api('/api/demo/seed', { method: 'POST' });
    assert.equal(seedRes.status, 200);

    const status1 = await api('/api/demo/status');
    assert.equal(status1.data.hasDemoData, true);
    assert.ok(status1.data.demoLeadCount >= 9);

    const clearRes = await api('/api/demo/clear', { method: 'POST' });
    assert.equal(clearRes.status, 200);

    const status2 = await api('/api/demo/status');
    assert.equal(status2.data.hasDemoData, false);

    // Real leads remain intact
    const leadsRes = await api('/api/leads');
    assert.equal(leadsRes.data.pagination.total, 3);
  });
});