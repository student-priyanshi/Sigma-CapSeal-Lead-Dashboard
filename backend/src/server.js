import { createApp } from './app.js';
import { env } from './config/env.js';
import { initSchemaAndCountries } from './db/init.js';

async function start() {
  try {
    await initSchemaAndCountries();
    const app = createApp();
    app.listen(env.port, () => {
      console.log(
        `Sigma CapSeal API server running on http://localhost:${env.port}`
      );
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    console.error(
      'Verify PostgreSQL is running and backend/.env credentials are correct, then run `npm run db:init`.'
    );
    process.exit(1);
  }
}

start();
