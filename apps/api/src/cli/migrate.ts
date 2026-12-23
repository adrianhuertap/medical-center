import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl, { max: 1 });
try {
  await runMigrations(db);
  console.log('Migrations applied.');
} finally {
  await pool.end();
}
