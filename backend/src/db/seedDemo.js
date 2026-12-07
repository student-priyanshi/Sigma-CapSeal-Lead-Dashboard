import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { getPool } from '../config/db.js';
import { initSchemaAndCountries } from './init.js';

const __filename = fileURLToPath(import.meta.url);

function isoDateOffset(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function getLastMondayOrThursday() {
  const d = new Date();
  for (let i = 0; i < 7; i += 1) {
    const check = new Date(d);
    check.setDate(d.getDate() - i);
    const day = check.getDay();
    if (day === 1 || day === 4) {
      return {
        report_date: check.toISOString().slice(0, 10),
        report_day: day === 1 ? 'Monday' : 'Thursday',
      };
    }
  }
  return { report_date: isoDateOffset(0), report_day: 'Monday' };
}

export async function seedDemoData(pool = getPool()) {
  await initSchemaAndCountries(pool);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create demo user if not exists
    const demoPasswordHash = await bcrypt.hash('Demo@1234', 10);
    const userRes = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role, is_demo)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, full_name, email, role`,
      ['Aarav Mehta (Demo Manager)', 'demo@sigmacapseal.com', demoPasswordHash, 'admin']
    );
    const demoUser = userRes.rows[0];

    const repHash = await bcrypt.hash('Demo@1234', 10);
    const repRes = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role, is_demo)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, full_name`,
      ['Priya Nair (Demo Sales)', 'priya.demo@sigmacapseal.com', repHash, 'sales']
    );
    const repUser = repRes.rows[0];

    // Check if demo leads already exist
    const existingDemo = await client.query('SELECT COUNT(*)::int AS cnt FROM leads WHERE is_demo = TRUE');
    if (existingDemo.rows[0].cnt > 0) {
      await client.query('COMMIT');
      return { alreadySeeded: true, demoUser };
    }

    // Set clearly labelled demo targets on countries only if currently 0
    const demoTargets = {
      USA: { companies: 30, decision_makers: 45, leads: 40, qualified: 15, meetings: 10 },
      Vietnam: { companies: 25, decision_makers: 35, leads: 30, qualified: 12, meetings: 8 },
      Philippines: { companies: 20, decision_makers: 30, leads: 25, qualified: 10, meetings: 7 },
    };

    const countryMap = {};
    const cRows = await client.query('SELECT id, name, target_leads FROM countries');
    for (const c of cRows.rows) {
      countryMap[c.name] = c.id;
      const t = demoTargets[c.name];
      if (t && c.target_leads === 0) {
        await client.query(
          `UPDATE countries
           SET target_companies = $1,
               target_decision_makers = $2,
               target_leads = $3,
               target_qualified_leads = $4,
               target_meetings = $5,
               notes = $6,
               updated_at = NOW()
           WHERE id = $7`,
          [
            t.companies,
            t.decision_makers,
            t.leads,
            t.qualified,
            t.meetings,
            '[DEMO] Sample target benchmark — edit to match your actual trade show campaign targets.',
            c.id,
          ]
        );
      }
    }

    const sampleLeads = [
      {
        company_name: '[DEMO] Pacific Nutraceuticals Inc.',
        website: 'https://pacificnutra.example.com',
        country: 'USA',
        industry: 'Nutraceuticals & Pharma',
        target_status: 'Engaged',
        contact_person: 'Michael Carter',
        designation: 'VP of Packaging Operations',
        email: 'm.carter@pacificnutra.example.com',
        phone: '+1-415-555-0142',
        product_requirement: 'Sigma CapSeal High-Speed Air-Cooled Induction Sealer (200 BPM)',
        lead_source: 'PACK EXPO Pre-Show Outreach',
        outreach_date: isoDateOffset(-10),
        last_response: 'Requested technical datasheet for 38mm-89mm bottle caps',
        last_response_date: isoDateOffset(-2),
        lead_status: 'Qualified',
        is_qualified: true,
        is_decision_maker: true,
        priority: 'High',
        owner: demoUser,
        next_action: 'Confirm booth demo slot and share voltage compatibility specs',
        next_follow_up_date: isoDateOffset(0),
        blocker_type: 'none',
        blocker_notes: '',
      },
      {
        company_name: '[DEMO] Heartland AgroChem Corp',
        website: 'https://heartlandagro.example.com',
        country: 'USA',
        industry: 'Agrochemicals',
        target_status: 'Engaged',
        contact_person: 'Sarah Jenkins',
        designation: 'Plant Engineering Manager',
        email: 'sjenkins@heartlandagro.example.com',
        phone: '+1-312-555-0188',
        product_requirement: 'Waterless Induction Cap Sealer for HDPE Jerrycans',
        lead_source: 'LinkedIn Trade Show List',
        outreach_date: isoDateOffset(-6),
        last_response: 'Confirmed interest in live trial at trade show booth',
        last_response_date: isoDateOffset(-1),
        lead_status: 'Meeting Booked',
        is_qualified: true,
        is_decision_maker: true,
        priority: 'High',
        owner: demoUser,
        next_action: 'Send booth map and calendar invite confirmation',
        next_follow_up_date: isoDateOffset(1),
        blocker_type: 'none',
        blocker_notes: '',
      },
      {
        company_name: '[DEMO] Midwest Beverage Bottlers',
        website: 'https://midwestbev.example.com',
        country: 'USA',
        industry: 'Food & Beverage',
        target_status: 'Blocked',
        contact_person: 'David Ross',
        designation: 'Procurement Lead',
        email: 'dross@midwestbev.example.com',
        phone: '+1-614-555-0195',
        product_requirement: 'Conveyor-mounted Induction Sealing System',
        lead_source: 'Exhibitor Directory',
        outreach_date: isoDateOffset(-14),
        last_response: 'No reply after 2 email follow-ups',
        last_response_date: null,
        lead_status: 'Contacted',
        is_qualified: false,
        is_decision_maker: true,
        priority: 'Medium',
        owner: repUser,
        next_action: 'Call front desk to verify direct line or alternate buyer',
        next_follow_up_date: isoDateOffset(-2),
        blocker_type: 'no_response',
        blocker_notes: '[DEMO] Two emails sent with no reply; phone goes to general voicemail.',
      },
      {
        company_name: '[DEMO] Mekong Pharma JSC',
        website: 'https://mekongpharma.example.vn',
        country: 'Vietnam',
        industry: 'Pharmaceuticals',
        target_status: 'Engaged',
        contact_person: 'Nguyen Minh Tuan',
        designation: 'Head of Production',
        email: 'tuan.nm@mekongpharma.example.vn',
        phone: '+84-28-5555-0112',
        product_requirement: 'GMP Stainless Steel Induction Cap Sealer',
        lead_source: 'Propak Vietnam Exhibitor Portal',
        outreach_date: isoDateOffset(-4),
        last_response: 'Asked for CE certification and Vietnam distributor support details',
        last_response_date: isoDateOffset(-1),
        lead_status: 'Interested',
        is_qualified: false,
        is_decision_maker: true,
        priority: 'High',
        owner: repUser,
        next_action: 'Send GMP compliance brochure & book Day-1 booth meeting',
        next_follow_up_date: isoDateOffset(0),
        blocker_type: 'none',
        blocker_notes: '',
      },
      {
        company_name: '[DEMO] Saigon Lubricants Co., Ltd.',
        website: 'https://saigonlube.example.vn',
        country: 'Vietnam',
        industry: 'Automotive Lubricants',
        target_status: 'Engaged',
        contact_person: 'Tran Thi Lan',
        designation: 'Supply Chain Director',
        email: 'lan.tran@saigonlube.example.vn',
        phone: '+84-28-5555-0164',
        product_requirement: 'Heavy-duty Induction Cap Sealer for 1L & 4L Lubricant Bottles',
        lead_source: 'Trade Association Referral',
        outreach_date: isoDateOffset(-9),
        last_response: 'Requested quotation for 2 units & spare coils',
        last_response_date: isoDateOffset(-3),
        lead_status: 'Qualified',
        is_qualified: true,
        is_decision_maker: true,
        priority: 'High',
        owner: demoUser,
        next_action: 'Finalize FOB Ho Chi Minh quote and schedule technical review',
        next_follow_up_date: isoDateOffset(2),
        blocker_type: 'none',
        blocker_notes: '',
      },
      {
        company_name: '[DEMO] Red River Food Packaging',
        website: 'https://redriverfood.example.vn',
        country: 'Vietnam',
        industry: 'Food & Condiments',
        target_status: 'Blocked',
        contact_person: 'Le Hoang Nam',
        designation: 'Maintenance Supervisor',
        email: 'invalid-old-email@redriverfood.example.vn',
        phone: '+84-24-5555-0109',
        product_requirement: 'Tabletop Semi-Auto Induction Sealer',
        lead_source: 'Cold Outreach Database',
        outreach_date: isoDateOffset(-8),
        last_response: 'Email bounced - contact left company',
        last_response_date: isoDateOffset(-7),
        lead_status: 'Contacted',
        is_qualified: false,
        is_decision_maker: false,
        priority: 'Low',
        owner: repUser,
        next_action: 'Identify new Plant Manager via LinkedIn',
        next_follow_up_date: isoDateOffset(-1),
        blocker_type: 'wrong_contact',
        blocker_notes: '[DEMO] Email bounced; previous contact no longer with firm.',
      },
      {
        company_name: '[DEMO] Manila BioHealth Laboratories',
        website: 'https://manilabiohealth.example.ph',
        country: 'Philippines',
        industry: 'Pharmaceuticals & OTC',
        target_status: 'Engaged',
        contact_person: 'Elena Santos',
        designation: 'VP Manufacturing',
        email: 'elena.santos@manilabiohealth.example.ph',
        phone: '+63-2-5555-0130',
        product_requirement: 'Sigma CapSeal Compact Inline Sealer with Foil Detector',
        lead_source: 'ProPak Philippines VIP Buyer List',
        outreach_date: isoDateOffset(-3),
        last_response: 'Meeting provisionally agreed for Day 2 afternoon',
        last_response_date: isoDateOffset(0),
        lead_status: 'Meeting Booked',
        is_qualified: true,
        is_decision_maker: true,
        priority: 'High',
        owner: demoUser,
        next_action: 'Await confirmation from Elena PA for exact 3 PM slot',
        next_follow_up_date: isoDateOffset(0),
        blocker_type: 'none',
        blocker_notes: '',
      },
      {
        company_name: '[DEMO] Cebu Agro Solutions Inc.',
        website: 'https://cebuagro.example.ph',
        country: 'Philippines',
        industry: 'Agrochemicals',
        target_status: 'In Outreach',
        contact_person: 'Marco Reyes',
        designation: 'Packaging Engineer',
        email: 'm.reyes@cebuagro.example.ph',
        phone: '+63-32-5555-0177',
        product_requirement: 'Corrosion-resistant Induction Cap Sealing Head',
        lead_source: 'Website Inquiry',
        outreach_date: isoDateOffset(-2),
        last_response: 'Replied asking for coil clearance specs for wide-mouth jars',
        last_response_date: isoDateOffset(-1),
        lead_status: 'Responded',
        is_qualified: false,
        is_decision_maker: true,
        priority: 'Medium',
        owner: repUser,
        next_action: 'Send coil drawing and schedule call',
        next_follow_up_date: isoDateOffset(3),
        blocker_type: 'other',
        blocker_notes: '[DEMO] Waiting on customer bottle cap CAD drawing to confirm coil fit.',
      },
      {
        company_name: '[DEMO] Luzon Bottling & Oils',
        website: 'https://luzonbottling.example.ph',
        country: 'Philippines',
        industry: 'Edible Oils',
        target_status: 'Target',
        contact_person: 'Carlos Mendoza',
        designation: 'Operations Coordinator',
        email: 'cmendoza@luzonbottling.example.ph',
        phone: '+63-2-5555-0199',
        product_requirement: 'Manual Induction Cap Sealer',
        lead_source: 'Partner Referral',
        outreach_date: isoDateOffset(-1),
        last_response: '',
        last_response_date: null,
        lead_status: 'New',
        is_qualified: false,
        is_decision_maker: false,
        priority: 'Low',
        owner: repUser,
        next_action: 'Send introductory Sigma CapSeal brochure via WhatsApp & Email',
        next_follow_up_date: isoDateOffset(1),
        blocker_type: 'none',
        blocker_notes: '',
      },
    ];

    for (const item of sampleLeads) {
      const countryId = countryMap[item.country];
      const compRes = await client.query(
        `INSERT INTO companies (name, website, country_id, industry, target_status, decision_maker_count, notes, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT (name, country_id) DO UPDATE SET target_status = EXCLUDED.target_status
         RETURNING id`,
        [
          item.company_name,
          item.website,
          countryId,
          item.industry,
          item.target_status,
          item.is_decision_maker ? 1 : 0,
          '[DEMO] Sample target account',
        ]
      );

      const leadRes = await client.query(
        `INSERT INTO leads (
          company_id, company_name, website, country_id, contact_person, designation,
          email, phone, product_requirement, lead_source, outreach_date, last_response,
          last_response_date, lead_status, is_qualified, is_decision_maker, priority,
          assigned_owner_id, assigned_owner, next_action, next_follow_up_date,
          blocker_type, blocker_notes, is_demo, created_by
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,TRUE,$24
        ) RETURNING id`,
        [
          compRes.rows[0].id,
          item.company_name,
          item.website,
          countryId,
          item.contact_person,
          item.designation,
          item.email,
          item.phone,
          item.product_requirement,
          item.lead_source,
          item.outreach_date,
          item.last_response,
          item.last_response_date,
          item.lead_status,
          item.is_qualified,
          item.is_decision_maker,
          item.priority,
          item.owner.id,
          item.owner.full_name,
          item.next_action,
          item.next_follow_up_date,
          item.blocker_type,
          item.blocker_notes,
          demoUser.id,
        ]
      );
      const leadId = leadRes.rows[0].id;

      // Outreach activity
      await client.query(
        `INSERT INTO outreach_activities (lead_id, activity_date, activity_type, description, owner_id, owner_name, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
        [
          leadId,
          `${item.outreach_date}T09:30:00Z`,
          'Email Sent',
          `[DEMO] Initial Sigma CapSeal trade show introduction sent to ${item.contact_person}.`,
          item.owner.id,
          item.owner.full_name,
        ]
      );

      if (item.last_response) {
        await client.query(
          `INSERT INTO outreach_activities (lead_id, activity_date, activity_type, description, owner_id, owner_name, is_demo)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
          [
            leadId,
            `${item.last_response_date || item.outreach_date}T14:15:00Z`,
            item.lead_status === 'Contacted' ? 'Follow-up' : 'Reply Received',
            `[DEMO] ${item.last_response}`,
            item.owner.id,
            item.owner.full_name,
          ]
        );
      }

      // Follow-up entry
      if (item.next_follow_up_date) {
        await client.query(
          `INSERT INTO follow_ups (lead_id, next_action, due_date, status, priority, owner_id, owner_name, notes, is_demo)
           VALUES ($1, $2, $3, 'Pending', $4, $5, $6, '[DEMO] Sample follow-up task', TRUE)`,
          [leadId, item.next_action, item.next_follow_up_date, item.priority, item.owner.id, item.owner.full_name]
        );
      }

      // Meeting entries for Meeting Booked leads
      if (item.lead_status === 'Meeting Booked') {
        const isConfirmed = item.country === 'USA';
        await client.query(
          `INSERT INTO meetings (lead_id, country_id, title, scheduled_at, status, meeting_mode, location_or_link, owner_id, owner_name, notes, is_demo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '[DEMO] Sample trade show booth meeting', TRUE)`,
          [
            leadId,
            countryId,
            `[DEMO] Sigma CapSeal Product Demo - ${item.company_name.replace('[DEMO] ', '')}`,
            `${isoDateOffset(5)}T15:00:00Z`,
            isConfirmed ? 'Confirmed' : 'Pending Confirmation',
            'Trade Show Booth',
            item.country === 'USA' ? 'Booth #S-412' : 'Booth #B-108',
            item.owner.id,
            item.owner.full_name,
          ]
        );
      }
    }

    // Create one demo Monday/Thursday report snapshot
    const { report_date, report_day } = getLastMondayOrThursday();
    await client.query(
      `INSERT INTO weekly_reports (
        report_date, report_day, country_scope, period_start, period_end,
        new_leads_added, qualified_leads, total_running_leads, total_target_leads, meetings_booked,
        priority_opportunities, blockers, next_steps, assigned_owner, due_date, summary_notes,
        generated_by, is_demo
      ) VALUES (
        $1, $2, 'All', $3, $4,
        4, 4, 9, 95, 2,
        $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10,
        $11, TRUE
      )
      ON CONFLICT (report_date, country_scope) DO NOTHING`,
      [
        report_date,
        report_day,
        isoDateOffset(-6),
        report_date,
        JSON.stringify([
          '[DEMO] Pacific Nutraceuticals Inc. (USA) — High-speed 200 BPM Air-Cooled Sealer',
          '[DEMO] Saigon Lubricants Co., Ltd. (Vietnam) — 2x Heavy-duty 1L/4L Line Sealers',
          '[DEMO] Manila BioHealth Laboratories (Philippines) — GMP Inline Sealer w/ Foil Detector',
        ]),
        JSON.stringify([
          '[DEMO] Midwest Beverage Bottlers (USA) — No response after 2 emails',
          '[DEMO] Red River Food Packaging (Vietnam) — Wrong contact / bounced email',
          '[DEMO] Cebu Agro Solutions Inc. (Philippines) — Awaiting bottle cap CAD drawing',
        ]),
        JSON.stringify([
          'Confirm booth slot with Manila BioHealth PA',
          'Send FOB Ho Chi Minh quotation to Saigon Lubricants',
          'Call Midwest Beverage Bottlers reception for alternate buyer',
        ]),
        demoUser.full_name,
        isoDateOffset(2),
        '[DEMO] Sample bi-weekly Monday/Thursday trade show pipeline summary.',
        demoUser.id,
      ]
    );

    await client.query('COMMIT');
    return { alreadySeeded: false, demoUser };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    try {
      const res = await seedDemoData();
      console.log('Demo seed result:', res);
      process.exit(0);
    } catch (err) {
      console.error('Demo seed failed:', err.message);
      process.exit(1);
    }
  })();
}
