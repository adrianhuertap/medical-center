import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createDb } from '../db/client';
import { buildApp } from '../http/app';
import { packageRoot } from '../package-root';

// Writes the OpenAPI document to docs/openapi.json at the repository root. Building the app
// needs a database handle, but nothing here queries it, so no database has to be running.
const { db, pool } = createDb('postgres://unused@localhost/unused', { max: 1 });
const app = await buildApp({
  db,
  config: {
    databaseUrl: 'unused',
    jwtSecret: 'unused-for-export',
    corsOrigins: [],
    clinicTimeZone: 'America/New_York',
    port: 0,
    logLevel: 'silent',
    loginAttemptsPerMinute: 10,
    trustProxyHops: 0,
  },
});

try {
  await app.ready();
  const outputFile = path.join(packageRoot(), '..', '..', 'docs', 'openapi.json');
  mkdirSync(path.dirname(outputFile), { recursive: true });
  writeFileSync(outputFile, `${JSON.stringify(app.swagger(), null, 2)}\n`);
  console.log(`OpenAPI document written to ${path.relative(process.cwd(), outputFile)}`);
} finally {
  await app.close();
  await pool.end();
}
