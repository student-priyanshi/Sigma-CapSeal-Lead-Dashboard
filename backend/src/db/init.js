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
