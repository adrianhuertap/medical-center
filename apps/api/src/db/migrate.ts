import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { packageRoot } from '../package-root';
import type { Db } from './client';
import type * as schema from './schema';

/** Applies the committed SQL migrations in apps/api/drizzle; already-applied ones are skipped. */
export async function runMigrations(db: Db): Promise<void> {
  // The migrator only needs the dialect's query methods, which every Db handle has.
  await migrate(db as NodePgDatabase<typeof schema>, {
    migrationsFolder: path.join(packageRoot(), 'drizzle'),
  });
}
