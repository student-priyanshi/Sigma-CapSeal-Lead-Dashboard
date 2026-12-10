import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { getPool } from '../config/db.js';
import { initSchemaAndCountries } from './init.js';

/**
 * Creates an Admin account, or promotes an existing account to Admin.
 *
 * Usage (run inside the backend folder):
 *   npm run db:create-admin -- "Full Name" admin@company.com StrongPassword123
 *
 * - If the email does not exist  -> a new Admin is created (password required).
 * - If the email already exists  -> that user becomes Admin (password optional: only changed if given).
 * Nothing else in the database is touched.
 */
export async function createOrPromoteAdmin({ fullName, email, password }, pool = getPool()) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Email is required.');

  const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);

  if (existing.rowCount > 0) {
    const hash = password ? await bcrypt.hash(String(password), 10) : null;
    await pool.query(
      `UPDATE users
       SET role = 'admin', is_active = TRUE,
           password_hash = COALESCE($1, password_hash), updated_at = NOW()
       WHERE id = $2`,
      [hash, existing.rows[0].id]
    );
    return { action: 'promoted', id: existing.rows[0].id, email: cleanEmail };
  }

  if (!fullName || !password) {
    throw new Error('Full name and password are required to create a new Admin.');
  }
  if (String(password).length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const hash = await bcrypt.hash(String(password), 10);
  const created = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, can_manage_leads, is_demo)
     VALUES ($1, $2, $3, 'admin', TRUE, FALSE)
     RETURNING id`,
    [String(fullName).trim(), cleanEmail, hash]
  );
  return { action: 'created', id: created.rows[0].id, email: cleanEmail };
}

const __filename = fileURLToPath(import.meta.url);
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    try {
      const [fullName, email, password] = process.argv.slice(2);
      if (!email) {
        console.error('Usage: npm run db:create-admin -- "Full Name" admin@company.com Password123');
        process.exit(1);
      }
      await initSchemaAndCountries();
      const result = await createOrPromoteAdmin({ fullName, email, password });
      console.log(`Admin ${result.action}: ${result.email} (id ${result.id})`);
      process.exit(0);
    } catch (err) {
      console.error('Failed:', err.message);
      process.exit(1);
    }
  })();
}