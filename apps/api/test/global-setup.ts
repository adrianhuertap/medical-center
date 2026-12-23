import { createDb } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { testDatabaseUrl } from './helpers/db';

/** Runs once before the test files: brings the test database to the latest schema. */
export default async function setup(): Promise<void> {
  const { db, pool } = createDb(testDatabaseUrl(), { max: 1 });
  try {
    await runMigrations(db);
  } finally {
    await pool.end();
  }
}
