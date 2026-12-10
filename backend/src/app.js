import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.routes.js';
import usersRoutes from './routes/users.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import countriesRoutes from './routes/countries.routes.js';
import companiesRoutes from './routes/companies.routes.js';
import leadsRoutes from './routes/leads.routes.js';
import outreachRoutes from './routes/outreach.routes.js';
import meetingsRoutes from './routes/meetings.routes.js';
import followupsRoutes from './routes/followups.routes.js';
import reportsRoutes from './routes/reports.routes.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin:
        env.corsOrigin === '*'
          ? true
          : env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '2mb' }));

  // API health check
  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'Sigma CapSeal Trade Show Lead Generation API',
      timestamp: new Date().toISOString(),
    });
  });

  // Authentication
  app.use('/api/auth', authRoutes);

  // User management (Admin only)
  app.use('/api/users', usersRoutes);

  // Dashboard
  app.use('/api/dashboard', dashboardRoutes);

  // Countries
  app.use('/api/countries', countriesRoutes);

  // Companies
  app.use('/api/companies', companiesRoutes);

  // Leads
  app.use('/api/leads', leadsRoutes);

  // Outreach
  app.use('/api/outreach', outreachRoutes);

  // Meetings
  app.use('/api/meetings', meetingsRoutes);

  // Follow-ups
  app.use('/api/followups', followupsRoutes);

  // Reports
  app.use('/api/reports', reportsRoutes);

  // Demo routes intentionally disabled.

  // Unknown API routes
  app.use((req, res) => {
    res.status(404).json({
      error: `Route ${req.method} ${req.originalUrl} not found.`,
    });
  });

  app.use(errorHandler);

  return app;
}