import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',

  databaseUrl: process.env.DATABASE_URL || '',
  databaseSsl: process.env.DATABASE_SSL === 'true',

  pgHost: process.env.PGHOST || 'localhost',
  pgPort: Number(process.env.PGPORT || 5432),
  pgDatabase: process.env.PGDATABASE || 'sigma_capseal_leads',
  pgUser: process.env.PGUSER || 'postgres',
  pgPassword: process.env.PGPASSWORD || '',

  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // Set ALLOW_PUBLIC_REGISTRATION=false to stop strangers from creating (Salesperson) accounts.
  allowPublicRegistration: String(process.env.ALLOW_PUBLIC_REGISTRATION ?? 'true').toLowerCase() !== 'false',

  corsOrigin:
    process.env.CORS_ORIGIN ||
    'http://localhost:5173,https://sigma-cap-seal-lead-dashboard.vercel.app',
};