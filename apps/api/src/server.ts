import { loadConfig } from './config';
import { createDb } from './db/client';
import { runMigrations } from './db/migrate';
import { buildApp } from './http/app';
import { ensureSlotWindow } from './schedule/slot-window';
import { seedIfEmpty } from './seed/seed';

/** How often a long-running server tops up the rolling slot window (e.g. across a week change). */
const SLOT_WINDOW_REFRESH_MS = 6 * 60 * 60 * 1000;

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl);

// Bring the database up to date before accepting traffic; each step is safe to repeat.
await runMigrations(db);
const startedAt = new Date();
const seeded = await seedIfEmpty(db, { now: startedAt, timeZone: config.clinicTimeZone });
const slotsCreated = await ensureSlotWindow(db, startedAt, config.clinicTimeZone);

const app = await buildApp({ db, config });
app.log.info({ seeded, slotsCreated }, 'Database ready');

const slotWindowRefresh = setInterval(() => {
  ensureSlotWindow(db, new Date(), config.clinicTimeZone)
    .then((created) => app.log.info({ slotsCreated: created }, 'Slot window refreshed'))
    .catch((error: unknown) => app.log.error({ err: error }, 'Slot window refresh failed'));
}, SLOT_WINDOW_REFRESH_MS);
slotWindowRefresh.unref();

async function shutDown(signal: string) {
  app.log.info({ signal }, 'Shutting down');
  clearInterval(slotWindowRefresh);
  await app.close();
  await pool.end();
  process.exit(0);
}

process.once('SIGTERM', () => void shutDown('SIGTERM'));
process.once('SIGINT', () => void shutDown('SIGINT'));

await app.listen({ port: config.port, host: '0.0.0.0' });
