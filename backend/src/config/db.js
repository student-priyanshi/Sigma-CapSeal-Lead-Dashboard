
import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

let activePool = null;

export function createPool() {
  if (env.databaseUrl) {
    return new Pool({
      connectionString: env.databaseUrl,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
  }

  return new Pool({
    host: env.pgHost,
    port: env.pgPort,
    database: env.pgDatabase,
    user: env.pgUser,
    password: env.pgPassword,
    ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15000,
  });
}

export function setPool(customPool) {
  activePool = customPool;
}

export function getPool() {
  if (!activePool) {
    activePool = createPool();
  }
  return activePool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

export async function withTransaction(fn) {
  const client = await getPool().connect();

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
