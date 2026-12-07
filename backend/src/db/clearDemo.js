import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);

export async function clearDemoData(pool = getPool()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM outreach_activities WHERE is_demo = TRUE');
    await client.query('DELETE FROM meetings WHERE is_demo = TRUE');
    await client.query('DELETE FROM follow_ups WHERE is_demo = TRUE');
    await client.query('DELETE FROM weekly_reports WHERE is_demo = TRUE');
    await client.query('DELETE FROM leads WHERE is_demo = TRUE');
    await client.query('DELETE FROM companies WHERE is_demo = TRUE');
    await client.query('COMMIT');
    return { cleared: true };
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
      await clearDemoData();
      console.log('Cleared all [DEMO] records successfully.');
      process.exit(0);
    } catch (err) {
      console.error('Failed to clear demo data:', err.message);
      process.exit(1);
    }
  })();
}
