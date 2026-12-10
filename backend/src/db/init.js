import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { env } from '../config/env.js';
import { getPool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BASE_COUNTRIES = [
  {
    name: 'USA',
    code: 'US',
    trade_show_name: 'PACK EXPO International / Pharma Packaging USA',
  },
  {
    name: 'Vietnam',
    code: 'VN',
    trade_show_name: 'Propak Vietnam / VietPharmTech',
  },
  {
    name: 'Philippines',
    code: 'PH',
    trade_show_name: 'ProPak Philippines / PackPrintPlas',
  },
];

export async function ensureDatabaseExists() {
  if (env.databaseUrl) {
    return;
  }
  const adminPool = new pg.Pool({
    host: env.pgHost,
    port: env.pgPort,
    database: 'postgres',
    user: env.pgUser,
    password: env.pgPassword,
  });

  try {
    const existing = await adminPool.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [env.pgDatabase]
    );
    if (existing.rowCount === 0) {
      const safeName = env.pgDatabase.replace(/[^a-zA-Z0-9_]/g, '');
      await adminPool.query(`CREATE DATABASE ${safeName}`);
      console.log(`Created PostgreSQL database "${safeName}".`);
    }
  } finally {
    await adminPool.end();
  }
}


const LEAD_STATUS_CHECK_SQL = `CHECK (lead_status IN ('New','Contacted','Responded','Interested','Qualified','Meeting Booked','Won','Not Interested','Lost'))`;

/**
 * Safe, repeatable migrations for databases that were created BEFORE the
 * role-based dashboard system. Nothing here deletes or rewrites existing rows.
 * Every step is allowed to fail on its own (for example when it was already applied).
 */
export async function runMigrations(pool = getPool()) {
  const steps = [
    // 1. New user columns (existing users keep working: active, no lead-management permission)
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS can_manage_leads BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`,

    // 2. Personal (per-salesperson) weekly reports. 0 = company-wide (all existing reports).
    `ALTER TABLE weekly_reports ADD COLUMN IF NOT EXISTS owner_id INTEGER NOT NULL DEFAULT 0`,

    // 3. Faster filtering of leads by owner
    `CREATE INDEX IF NOT EXISTS idx_leads_assigned_owner ON leads(assigned_owner_id)`,
  ];

  for (const sql of steps) {
    try {
      await pool.query(sql);
    } catch (err) {
      console.warn(`Migration step skipped (${err.message}): ${sql.slice(0, 70)}...`);
    }
  }

  // 3b. Replace the old (date, scope) uniqueness by (date, scope, owner).
  // The old constraint is dropped ONLY after the new unique index exists.
  try {
    await pool.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_weekly_reports_date_scope_owner
       ON weekly_reports (report_date, country_scope, owner_id)`
    );
    const uniques = await pool.query(
      `SELECT conname, pg_get_constraintdef(oid) AS def
       FROM pg_constraint
       WHERE conrelid = 'weekly_reports'::regclass AND contype = 'u'`
    );
    for (const row of uniques.rows) {
      const normalized = String(row.def).replace(/\s+/g, ' ').toLowerCase();
      if (normalized === 'unique (report_date, country_scope)') {
        await pool.query(`ALTER TABLE weekly_reports DROP CONSTRAINT "${row.conname}"`);
      }
    }
  } catch (err) {
    console.warn(`Migration step skipped (weekly report uniqueness): ${err.message}`);
  }

  // 4. Allow the new "Won" lead status (only when the old CHECK constraint is still in place).
  // The constraint is found by its definition, not by its name, so it works whatever it is called.
  try {
    const checks = await pool.query(
      `SELECT conname, pg_get_constraintdef(oid) AS def
       FROM pg_constraint
       WHERE conrelid = 'leads'::regclass AND contype = 'c'`
    );
    for (const row of checks.rows) {
      const def = String(row.def);
      if (def.includes('lead_status') && !def.includes("'Won'")) {
        await pool.query(`ALTER TABLE leads DROP CONSTRAINT "${row.conname}"`);
        await pool.query(
          `ALTER TABLE leads ADD CONSTRAINT leads_lead_status_check ${LEAD_STATUS_CHECK_SQL}`
        );
        console.log('Migration: added "Won" to allowed lead statuses.');
      }
    }
  } catch (err) {
    console.warn(`Migration step skipped (lead status): ${err.message}`);
  }
}

export async function initSchemaAndCountries(pool = getPool()) {
  let schemaExists = false;
  try {
    await pool.query('SELECT 1 FROM weekly_reports LIMIT 1');
    schemaExists = true;
  } catch {
    schemaExists = false;
  }

  if (!schemaExists) {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(sql);
  }

  await runMigrations(pool);

  for (const country of BASE_COUNTRIES) {
    await pool.query(
      `INSERT INTO countries (name, code, trade_show_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING`,
      [country.name, country.code, country.trade_show_name]
    );
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    try {
      await ensureDatabaseExists();
      await initSchemaAndCountries();
      console.log('Database schema and countries initialized successfully.');
      process.exit(0);
    } catch (err) {
      console.error('Failed to initialize database:', err.message);
      process.exit(1);
    }
  })();
}