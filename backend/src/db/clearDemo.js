
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);

export async function clearDemoData(pool = getPool()) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Delete demo-related activities first.
    await client.query(
      'DELETE FROM outreach_activities WHERE is_demo = TRUE'
    );

    // Delete demo meetings.
    await client.query(
      'DELETE FROM meetings WHERE is_demo = TRUE'
    );

    // Delete demo follow-ups.
    await client.query(
      'DELETE FROM follow_ups WHERE is_demo = TRUE'
    );

    // Delete demo reports.
    await client.query(
      'DELETE FROM weekly_reports WHERE is_demo = TRUE'
    );

    // Delete demo leads.
    await client.query(
      'DELETE FROM leads WHERE is_demo = TRUE'
    );

    // Delete demo companies.
    await client.query(
      'DELETE FROM companies WHERE is_demo = TRUE'
    );

    // Remove demo users only.
    await client.query(
      'DELETE FROM users WHERE is_demo = TRUE'
    );

    // Restore country targets created by the demo seed,
    // but only when their demo marker is still present.
    await client.query(`
      UPDATE countries
      SET
        target_companies = 0,
        target_decision_makers = 0,
        target_leads = 0,
        target_qualified_leads = 0,
        target_meetings = 0,
        notes = '',
        updated_at = NOW()
      WHERE notes LIKE '[DEMO]%'
    `);

    await client.query('COMMIT');

    return {
      cleared: true,
      message: 'Demo records and demo accounts removed successfully.',
    };

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;

  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    try {
      const result = await clearDemoData();

      console.log(result.message);

      process.exit(0);

    } catch (error) {
      console.error(
        'Failed to clear demo data:',
        error.message
      );

      process.exit(1);
    }
  })();
}
