
import dotenv from 'dotenv';

dotenv.config();

export const env = {
  // Server configuration
  port: Number(process.env.PORT || 5000),

  nodeEnv: process.env.NODE_ENV || 'development',

  // PostgreSQL database
  databaseUrl: process.env.DATABASE_URL || '',

  pgHost: process.env.PGHOST || 'localhost',

  pgPort: Number(process.env.PGPORT || 5432),

  pgDatabase:
    process.env.PGDATABASE || 'sigma_capseal_leads',

  pgUser: process.env.PGUSER || 'postgres',

  pgPassword: process.env.PGPASSWORD || '',

  // Authentication
  jwtSecret:
    process.env.JWT_SECRET ||
    'sigma_capseal_dev_jwt_secret_key_2026',

  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // Allowed frontend origins
  corsOrigin:
    process.env.CORS_ORIGIN ||
    'http://localhost:5173,https://sigma-cap-seal-lead-dashboard.vercel.app',
};
