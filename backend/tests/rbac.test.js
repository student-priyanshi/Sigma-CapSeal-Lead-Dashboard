/**
 * Role-Based Access Control tests:
 * Admin sees everything, every Salesperson sees ONLY their own assigned data.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { newDb } from 'pg-mem';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret';

const { setPool } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { initSchemaAndCountries } = await import('../src/db/init.js');
const { createOrPromoteAdmin } = await import('../src/db/createAdmin.js');
const { createApp } = await import('../src/app.js');

let server;
let baseUrl;
const tokens = {};
const ids = {};
const leadIds = {};

async function call(token, path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const init = { ...options, headers };
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.json);
  }
  const res = await fetch(`${baseUrl}${path}`, init);
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

async function login(email, password = 'Password123') {
  const res = await call(null, '/api/auth/login', { method: 'POST', json: { email, password } });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.data.token;
}

describe('Role-based dashboards & data isolation', () => {
  before(async () => {
    let pool;
    if (process.env.TEST_DATABASE_URL) {
      // Optional: run the same tests against a REAL PostgreSQL database.
      // SAFETY: the database name must contain "test" because the tests wipe the public schema.
      const dbName = new URL(process.env.TEST_DATABASE_URL).pathname;
      assert.ok(/test/i.test(dbName), 'TEST_DATABASE_URL must point to a database whose name contains "test".');
      pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
      await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    } else {
      const mem = newDb({ autoCreateForeignKeyIndices: true });
      const { Pool } = mem.adapters.createPg();
      pool = new Pool();
    }
    setPool(pool);
    await initSchemaAndCountries(pool);
    await createOrPromoteAdmin(
      { fullName: 'Admin Boss', email: 'admin@sigma.test', password: 'Password123' },
      pool
    );

    server = http.createServer(createApp());
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    tokens.admin = await login('admin@sigma.test');

    // Admin creates three salespersons
    for (const [key, name] of [['A', 'Alice Sales'], ['B', 'Bob Sales'], ['C', 'Carol Sales']]) {
      const res = await call(tokens.admin, '/api/users', {
        method: 'POST',
        json: { full_name: name, email: `${key.toLowerCase()}@sigma.test`, password: 'Password123', role: 'sales' },
      });
      assert.equal(res.status, 201);
      ids[key] = res.data.user.id;
      tokens[key] = await login(`${key.toLowerCase()}@sigma.test`);
    }
    const me = await call(tokens.admin, '/api/auth/me');
    ids.admin = me.data.user.id;

    // Admin creates leads: A=3 (1 won, 1 qualified), B=2 (1 lost), C=1, admin/unassigned=1
    const plan = [
      ['A1', 'A', 'USA', 'Won'],
      ['A2', 'A', 'USA', 'Qualified'],
      ['A3', 'A', 'Vietnam', 'Contacted'],
      ['B1', 'B', 'Philippines', 'Lost'],
      ['B2', 'B', 'USA', 'Interested'],
      ['C1', 'C', 'Vietnam', 'New'],
      ['U1', null, 'USA', 'New'],
    ];
    for (const [key, owner, country, status] of plan) {
      const res = await call(tokens.admin, '/api/leads', {
        method: 'POST',
        json: {
          company_name: `Company ${key}`,
          contact_person: `Contact ${key}`,
          country,
          lead_status: status,
          assigned_owner_id: owner ? ids[owner] : null,
          next_action: `Action ${key}`,
          next_follow_up_date: '2026-01-10',
        },
      });
      assert.equal(res.status, 201, JSON.stringify(res.data));
      leadIds[key] = res.data.lead.id;
    }

    // A meeting + outreach for A1 and B2 (created by admin)
    for (const key of ['A1', 'B2']) {
      const m = await call(tokens.admin, '/api/meetings', {
        method: 'POST',
        json: { lead_id: leadIds[key], title: `Meeting ${key}`, scheduled_at: '2026-12-20T10:00:00Z' },
      });
      assert.equal(m.status, 201);
      const o = await call(tokens.admin, '/api/outreach', {
        method: 'POST',
        json: { lead_id: leadIds[key], activity_type: 'Call', description: `Called ${key}` },
      });
      assert.equal(o.status, 201);
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('Admin sees all leads, company analytics and every salesperson performance', async () => {
    const leads = await call(tokens.admin, '/api/leads?limit=100');
    assert.equal(leads.data.pagination.total, 7);

    const overview = await call(tokens.admin, '/api/dashboard/overview');
    assert.equal(overview.data.scope, 'company');
    assert.equal(overview.data.kpis.totalLeads, 7);
    assert.equal(overview.data.performance.wonLeads, 1);
    assert.equal(overview.data.performance.lostLeads, 1);

    const sp = await call(tokens.admin, '/api/dashboard/salespeople');
    assert.equal(sp.status, 200);
    const byName = Object.fromEntries(sp.data.salespeople.map((s) => [s.full_name, s]));
    assert.equal(byName['Alice Sales'].totalLeads, 3);
    assert.equal(byName['Alice Sales'].wonLeads, 1);
    assert.equal(byName['Alice Sales'].conversionRate, 33.3);
    assert.equal(byName['Bob Sales'].totalLeads, 2);
    assert.equal(byName['Bob Sales'].lostLeads, 1);
    assert.equal(byName['Carol Sales'].totalLeads, 1);
    assert.equal(sp.data.unassignedLeads, 1);
    assert.equal(sp.data.company.totalLeads, 7);

    // Admin can drill into one salesperson
    const alice = await call(tokens.admin, `/api/dashboard/overview?owner_id=${ids.A}`);
    assert.equal(alice.data.scope, 'personal');
    assert.equal(alice.data.kpis.totalLeads, 3);

    const fu = await call(tokens.admin, '/api/followups');
    assert.equal(fu.data.all.length, 7);
    const mt = await call(tokens.admin, '/api/meetings');
    assert.equal(mt.data.meetings.length, 2);
  });

  it('Salesperson A sees ONLY A data; B and C see only their own', async () => {
    const expected = { A: 3, B: 2, C: 1 };
    for (const key of ['A', 'B', 'C']) {
      const leads = await call(tokens[key], '/api/leads?limit=100');
      assert.equal(leads.data.pagination.total, expected[key]);
      for (const l of leads.data.leads) {
        assert.equal(l.assigned_owner_id, ids[key]);
      }

      const overview = await call(tokens[key], '/api/dashboard/overview');
      assert.equal(overview.data.scope, 'personal');
      assert.equal(overview.data.kpis.totalLeads, expected[key]);

      const fu = await call(tokens[key], '/api/followups');
      assert.equal(fu.data.all.length, expected[key]);
    }

    // A: 1 won, 1 qualified(+won), conversion 33.3, meeting only for A1
    const a = await call(tokens.A, '/api/dashboard/overview');
    assert.equal(a.data.performance.wonLeads, 1);
    assert.equal(a.data.performance.lostLeads, 0);
    assert.equal(a.data.performance.conversionRate, 33.3);
    assert.equal(a.data.kpis.meetingsBooked, 1);

    const b = await call(tokens.B, '/api/dashboard/overview');
    assert.equal(b.data.performance.lostLeads, 1);
    assert.equal(b.data.performance.wonLeads, 0);

    const aMeet = await call(tokens.A, '/api/meetings');
    assert.deepEqual(aMeet.data.meetings.map((m) => m.title), ['Meeting A1']);
    const bMeet = await call(tokens.B, '/api/meetings');
    assert.deepEqual(bMeet.data.meetings.map((m) => m.title), ['Meeting B2']);
    const cMeet = await call(tokens.C, '/api/meetings');
    assert.equal(cMeet.data.meetings.length, 0);

    const aOpp = await call(tokens.A, '/api/dashboard/opportunities-blockers');
    const everyOpp = [...aOpp.data.highPriorityCompanies, ...aOpp.data.interestedProspects];
    for (const l of everyOpp) assert.equal(l.assigned_owner_id, ids.A);

    // Country dashboards still work and are scoped
    const aCountries = await call(tokens.A, '/api/countries');
    const total = aCountries.data.countries.reduce((s, c) => s + c.metrics.totalLeads, 0);
    assert.equal(total, 3);
    const aUsa = await call(tokens.A, '/api/countries/USA');
    assert.equal(aUsa.status, 200);
    assert.equal(aUsa.data.leads.length, 2);
    for (const l of aUsa.data.leads) assert.equal(l.assigned_owner_id, ids.A);

    // Export contains only own leads
    const csv = await call(tokens.A, '/api/leads/export?format=csv');
    assert.ok(csv.data.includes('Company A1'));
    assert.ok(!csv.data.includes('Company B1'));
    assert.ok(!csv.data.includes('Company U1'));
  });

  it('Salesperson cannot read or change another salesperson data by changing IDs or URLs', async () => {
    const bLead = leadIds.B2;
    const bFollowUps = (await call(tokens.admin, `/api/leads/${bLead}`)).data.followUps;
    const bMeeting = (await call(tokens.admin, `/api/leads/${bLead}`)).data.meetings[0];
    const bActivity = (await call(tokens.admin, `/api/leads/${bLead}`)).data.outreachActivities[0];

    assert.equal((await call(tokens.A, `/api/leads/${bLead}`)).status, 404);
    assert.equal(
      (await call(tokens.A, `/api/leads/${bLead}`, { method: 'PUT', json: { contact_person: 'Hacked' } })).status,
      404
    );
    assert.equal(
      (await call(tokens.A, `/api/leads/${bLead}/status`, { method: 'PATCH', json: { lead_status: 'Won' } })).status,
      404
    );
    assert.equal((await call(tokens.A, `/api/leads/${bLead}`, { method: 'DELETE' })).status, 403);
    assert.equal((await call(tokens.A, `/api/outreach/lead/${bLead}`)).status, 404);
    assert.equal(
      (await call(tokens.A, '/api/outreach', {
        method: 'POST',
        json: { lead_id: bLead, activity_type: 'Call', description: 'x' },
      })).status,
      404
    );
    assert.equal(
      (await call(tokens.A, '/api/followups', {
        method: 'POST',
        json: { lead_id: bLead, next_action: 'x', due_date: '2026-12-30' },
      })).status,
      404
    );
    assert.equal(
      (await call(tokens.A, '/api/meetings', {
        method: 'POST',
        json: { lead_id: bLead, title: 'x', scheduled_at: '2026-12-30T10:00:00Z' },
      })).status,
      404
    );
    assert.equal(
      (await call(tokens.A, `/api/followups/${bFollowUps[0].id}`, { method: 'PUT', json: { status: 'Completed' } })).status,
      404
    );
    assert.equal((await call(tokens.A, `/api/followups/${bFollowUps[0].id}`, { method: 'DELETE' })).status, 404);
    assert.equal(
      (await call(tokens.A, `/api/meetings/${bMeeting.id}`, { method: 'PUT', json: { status: 'Cancelled' } })).status,
      404
    );
    assert.equal((await call(tokens.A, `/api/meetings/${bMeeting.id}`, { method: 'DELETE' })).status, 404);
    assert.equal((await call(tokens.A, `/api/outreach/${bActivity.id}`, { method: 'DELETE' })).status, 404);

    // Query-parameter tampering
    assert.equal((await call(tokens.A, `/api/leads?owner_id=${ids.B}`)).status, 403);
    assert.equal((await call(tokens.A, `/api/dashboard/overview?owner_id=${ids.B}`)).status, 403);
    assert.equal((await call(tokens.A, `/api/followups?owner_id=${ids.B}`)).status, 403);
    assert.equal((await call(tokens.A, `/api/meetings?owner_id=${ids.B}`)).status, 403);
    // owner_id = themselves is fine
    assert.equal((await call(tokens.A, `/api/leads?owner_id=${ids.A}`)).status, 200);

    // B's data is untouched
    const stillB = await call(tokens.admin, `/api/leads/${bLead}`);
    assert.equal(stillB.data.lead.contact_person, 'Contact B2');
    assert.equal(stillB.data.lead.lead_status, 'Meeting Booked'); // set by Admin's meeting, NOT changed by A
  });

  it('Salesperson cannot use Admin-only features', async () => {
    assert.equal((await call(tokens.A, '/api/users')).status, 403);
    assert.equal(
      (await call(tokens.A, '/api/users', {
        method: 'POST',
        json: { full_name: 'Evil', email: 'evil@sigma.test', password: 'Password123', role: 'admin' },
      })).status,
      403
    );
    assert.equal(
      (await call(tokens.A, `/api/users/${ids.A}`, { method: 'PUT', json: { role: 'admin' } })).status,
      403
    );
    assert.equal((await call(tokens.A, '/api/dashboard/salespeople')).status, 403);
    assert.equal(
      (await call(tokens.A, `/api/leads/${leadIds.A1}/assign`, { method: 'PATCH', json: { assigned_owner_id: ids.B } })).status,
      403
    );
    const countries = await call(tokens.A, '/api/countries');
    assert.equal(
      (await call(tokens.A, `/api/countries/${countries.data.countries[0].id}/targets`, {
        method: 'PUT',
        json: { target_leads: 999 },
      })).status,
      403
    );
    assert.equal(
      (await call(tokens.A, '/api/companies', { method: 'POST', json: { name: 'X', country: 'USA' } })).status,
      403
    );

    // /auth/users does not leak colleagues
    const users = await call(tokens.A, '/api/auth/users');
    assert.equal(users.data.users.length, 1);
    assert.equal(users.data.users[0].id, ids.A);

    // Salesperson cannot add / import leads without authorisation
    assert.equal(
      (await call(tokens.A, '/api/leads', {
        method: 'POST',
        json: { company_name: 'Sneaky Co', contact_person: 'Me', country: 'USA' },
      })).status,
      403
    );
  });

  it('Public registration can never create an Admin; a forged token role is ignored', async () => {
    const reg = await call(null, '/api/auth/register', {
      method: 'POST',
      json: { full_name: 'Mallory', email: 'mallory@sigma.test', password: 'Password123', role: 'admin' },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'sales');
    const me = await call(reg.data.token, '/api/auth/me');
    assert.equal(me.data.user.role, 'sales');
    assert.equal((await call(reg.data.token, '/api/users')).status, 403);

    // Token claiming role=admin for a salesperson: the role is read from the DATABASE, so it fails.
    const forged = jwt.sign(
      { id: ids.A, email: 'a@sigma.test', full_name: 'Alice Sales', role: 'admin' },
      env.jwtSecret
    );
    assert.equal((await call(forged, '/api/users')).status, 403);
    const forgedLeads = await call(forged, '/api/leads?limit=100');
    assert.equal(forgedLeads.data.pagination.total, 3);

    // A new self-registered user has no leads
    const empty = await call(reg.data.token, '/api/leads');
    assert.equal(empty.data.pagination.total, 0);
  });

  it('Admin can authorise a salesperson to add/delete leads - still only for themselves', async () => {
    const grant = await call(tokens.admin, `/api/users/${ids.C}`, {
      method: 'PUT',
      json: { can_manage_leads: true },
    });
    assert.equal(grant.status, 200);
    assert.equal(grant.data.user.can_manage_leads, true);

    // C tries to create a lead owned by B -> forced to C
    const created = await call(tokens.C, '/api/leads', {
      method: 'POST',
      json: {
        company_name: 'Carol New Co',
        contact_person: 'Zed',
        country: 'Philippines',
        assigned_owner_id: ids.B,
        assigned_owner: 'Bob Sales',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.lead.assigned_owner_id, ids.C);
    assert.equal(created.data.lead.assigned_owner, 'Carol Sales');

    // C cannot give the lead away through an edit
    const edit = await call(tokens.C, `/api/leads/${created.data.lead.id}`, {
      method: 'PUT',
      json: { assigned_owner_id: ids.B, lead_status: 'Contacted' },
    });
    assert.equal(edit.status, 200);
    assert.equal(edit.data.lead.assigned_owner_id, ids.C);
    assert.equal(edit.data.lead.lead_status, 'Contacted');

    // C cannot delete B's lead, but can delete their own
    assert.equal((await call(tokens.C, `/api/leads/${leadIds.B1}`, { method: 'DELETE' })).status, 404);
    assert.equal((await call(tokens.C, `/api/leads/${created.data.lead.id}`, { method: 'DELETE' })).status, 200);

    // Revoke again
    await call(tokens.admin, `/api/users/${ids.C}`, { method: 'PUT', json: { can_manage_leads: false } });
    assert.equal(
      (await call(tokens.C, '/api/leads', {
        method: 'POST',
        json: { company_name: 'Nope', contact_person: 'X', country: 'USA' },
      })).status,
      403
    );
  });

  it('Salesperson can work on own leads (status, outreach, follow-ups, meetings)', async () => {
    const st = await call(tokens.A, `/api/leads/${leadIds.A3}/status`, {
      method: 'PATCH',
      json: { lead_status: 'Won' },
    });
    assert.equal(st.status, 200);
    assert.equal(st.data.lead.is_qualified, true);

    assert.equal(
      (await call(tokens.A, '/api/outreach', {
        method: 'POST',
        json: { lead_id: leadIds.A3, activity_type: 'Email Sent', description: 'Sent quote' },
      })).status,
      201
    );
    const fu = await call(tokens.A, '/api/followups', {
      method: 'POST',
      json: { lead_id: leadIds.A3, next_action: 'Send contract', due_date: '2026-12-31', owner_name: 'Someone Else' },
    });
    assert.equal(fu.status, 201);
    assert.equal(fu.data.followUp.owner_id, ids.A);
    assert.equal(fu.data.followUp.owner_name, 'Alice Sales'); // typed name ignored
    assert.equal(
      (await call(tokens.A, `/api/followups/${fu.data.followUp.id}`, { method: 'PUT', json: { status: 'Completed' } })).status,
      200
    );
    const mt = await call(tokens.A, '/api/meetings', {
      method: 'POST',
      json: { lead_id: leadIds.A3, title: 'Contract call', scheduled_at: '2026-12-29T09:00:00Z' },
    });
    assert.equal(mt.status, 201);
    assert.equal(mt.data.meeting.owner_id, ids.A);

    // Won lead is not pushed back to "Meeting Booked" by booking a meeting
    const lead = await call(tokens.A, `/api/leads/${leadIds.A3}`);
    assert.equal(lead.data.lead.lead_status, 'Won');

    const a = await call(tokens.A, '/api/dashboard/overview');
    assert.equal(a.data.performance.wonLeads, 2);
    assert.equal(a.data.performance.conversionRate, 66.7);
  });

  it('Reports: personal for salesperson, company-wide for Admin, isolated between users', async () => {
    const aRep = await call(tokens.A, '/api/reports/generate', {
      method: 'POST',
      json: { report_date: '2026-12-07', country_scope: 'All', owner_id: ids.B }, // owner_id is ignored
    });
    assert.equal(aRep.status, 201);
    assert.equal(aRep.data.report.owner_id, ids.A);
    assert.equal(aRep.data.report.total_running_leads, 3);

    const bRep = await call(tokens.B, '/api/reports/generate', {
      method: 'POST',
      json: { report_date: '2026-12-07', country_scope: 'All' },
    });
    assert.equal(bRep.status, 201);
    assert.equal(bRep.data.report.total_running_leads, 2);
    assert.notEqual(bRep.data.report.id, aRep.data.report.id);

    const company = await call(tokens.admin, '/api/reports/generate', {
      method: 'POST',
      json: { report_date: '2026-12-07', country_scope: 'All' },
    });
    assert.equal(company.status, 201);
    assert.equal(company.data.report.owner_id, 0);
    assert.equal(company.data.report.total_running_leads, 7);

    const aList = await call(tokens.A, '/api/reports');
    assert.deepEqual(aList.data.reports.map((r) => r.id), [aRep.data.report.id]);
    const adminList = await call(tokens.admin, '/api/reports');
    assert.equal(adminList.data.reports.length, 3);

    assert.equal((await call(tokens.B, `/api/reports/${aRep.data.report.id}`)).status, 404);
    assert.equal((await call(tokens.A, `/api/reports/${company.data.report.id}`)).status, 404);
    assert.equal((await call(tokens.A, `/api/reports/${bRep.data.report.id}/export?format=xlsx`)).status, 404);
    assert.equal((await call(tokens.A, `/api/reports/${bRep.data.report.id}`, { method: 'DELETE' })).status, 404);
    assert.equal((await call(tokens.admin, `/api/reports/${aRep.data.report.id}`)).status, 200);
    assert.equal((await call(tokens.A, `/api/reports/${aRep.data.report.id}/export?format=xlsx`)).status, 200);
  });

  it('Admin re-assigns leads; follow-ups move with them; user safety rules hold', async () => {
    const before = await call(tokens.admin, `/api/leads/${leadIds.C1}`);
    assert.equal(before.data.lead.assigned_owner_id, ids.C);

    const assign = await call(tokens.admin, `/api/leads/${leadIds.C1}/assign`, {
      method: 'PATCH',
      json: { assigned_owner_id: ids.B },
    });
    assert.equal(assign.status, 200);
    assert.equal(assign.data.lead.assigned_owner, 'Bob Sales');

    const bFu = await call(tokens.B, '/api/followups');
    assert.ok(bFu.data.all.some((f) => f.lead_id === leadIds.C1));
    const cFu = await call(tokens.C, '/api/followups');
    assert.ok(!cFu.data.all.some((f) => f.lead_id === leadIds.C1));
    assert.equal((await call(tokens.C, `/api/leads/${leadIds.C1}`)).status, 404);

    // Admin cannot remove own admin rights / deactivate self / delete self
    assert.equal((await call(tokens.admin, `/api/users/${ids.admin}`, { method: 'PUT', json: { role: 'sales' } })).status, 400);
    assert.equal((await call(tokens.admin, `/api/users/${ids.admin}`, { method: 'PUT', json: { is_active: false } })).status, 400);
    assert.equal((await call(tokens.admin, `/api/users/${ids.admin}`, { method: 'DELETE' })).status, 400);

    // Deleting a user that still owns leads needs a reassignment target
    assert.equal((await call(tokens.admin, `/api/users/${ids.B}`, { method: 'DELETE' })).status, 409);
    const del = await call(tokens.admin, `/api/users/${ids.B}?reassign_to=${ids.A}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.ok(del.data.reassignedLeads >= 3);
    const aNow = await call(tokens.A, '/api/leads?limit=100');
    assert.ok(aNow.data.pagination.total >= 6);
  });

  it('Deactivated accounts cannot log in or keep using their token', async () => {
    const off = await call(tokens.admin, `/api/users/${ids.C}`, { method: 'PUT', json: { is_active: false } });
    assert.equal(off.status, 200);
    assert.equal((await call(tokens.C, '/api/leads')).status, 401);
    const res = await call(null, '/api/auth/login', {
      method: 'POST',
      json: { email: 'c@sigma.test', password: 'Password123' },
    });
    assert.equal(res.status, 401);

    await call(tokens.admin, `/api/users/${ids.C}`, { method: 'PUT', json: { is_active: true, password: 'NewPass456' } });
    const res2 = await call(null, '/api/auth/login', {
      method: 'POST',
      json: { email: 'c@sigma.test', password: 'NewPass456' },
    });
    assert.equal(res2.status, 200);
  });
});