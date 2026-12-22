import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { seedDatabase, truncateAllTables } from '../seed/seed';

// Wipes every table and re-seeds the demo data (local development and E2E runs only).
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to reset the database with NODE_ENV=production.');
  process.exit(1);
}

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl, { max: 1 });
try {
  await db.transaction(async (transaction) => {
    await truncateAllTables(transaction);
    await seedDatabase(transaction, { now: new Date(), timeZone: config.clinicTimeZone });
  });
  console.log('Database reset and re-seeded.');
} finally {
  await pool.end();
}
