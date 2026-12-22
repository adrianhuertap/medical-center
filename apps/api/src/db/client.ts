import pg from 'pg';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { drizzle, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

/**
 * A database handle: either the pool-backed database or an open transaction. Typing it this
 * way lets every service and helper run unchanged inside a caller's transaction.
 */
export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export function createDb(url: string, opts: { max?: number } = {}): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url, max: opts.max ?? 10 });
  const db = drizzle({ client: pool, schema });
  return { db, pool };
}
