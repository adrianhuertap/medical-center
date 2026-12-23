import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { ensureSlotWindow } from '../schedule/slot-window';
import { seedIfEmpty } from '../seed/seed';

// Safe to re-run: seeds demo data only into an empty database, then tops up the slot window.
const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl, { max: 1 });
try {
  const now = new Date();
  const seeded = await seedIfEmpty(db, { now, timeZone: config.clinicTimeZone });
  console.log(
    seeded
      ? 'Seeded demo data: 1 admin, 4 patients, 8 doctors, appointments.'
      : 'Database already has users; demo seed skipped.',
  );
  const created = await ensureSlotWindow(db, now, config.clinicTimeZone);
  console.log(`Slot window: ${created} new slots.`);
} finally {
  await pool.end();
}
