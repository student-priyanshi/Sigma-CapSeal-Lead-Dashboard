
import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import countriesRoutes from './routes/countries.routes.js';
import companiesRoutes from './routes/companies.routes.js';
import leadsRoutes from './routes/leads.routes.js';
import outreachRoutes from './routes/outreach.routes.js';
import meetingsRoutes from './routes/meetings.routes.js';
import followupsRoutes from './routes/followups.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import demoRoutes from './routes/demo.routes.js';

export function createApp() {
  const app = express();

  const allowedOrigins =
    env.corsOrigin === '*'
      ? true
      : env.corsOrigin.split(',').map((origin) => origin.trim());

  app.use(
    cors({
      origin: allowedOrigins,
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

  // Dashboard APIs
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/countries', countriesRoutes);
  app.use('/api/companies', companiesRoutes);
  app.use('/api/leads', leadsRoutes);
  app.use('/api/outreach', outreachRoutes);
  app.use('/api/meetings', meetingsRoutes);
  app.use('/api/followups', followupsRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/demo', demoRoutes);

  // Unknown routes
  app.use((req, res) => {
    res.status(404).json({
      error: `Route ${req.method} ${req.originalUrl} not found.`,
    });
  });

  app.use(errorHandler);

  return app;
}
