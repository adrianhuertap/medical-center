import { and, gte, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import { doctorDaysOff, doctors, slots } from '../db/schema';
import { addDays, startOfClinicWeek } from './clinic-time';
import { generateSlotsForWeek } from './generate-slots';

/** Weeks kept materialized: the previous week, the current week and the next three. */
const WINDOW_WEEKS = 5;

/**
 * Materializes one Monday-start week of slots for every doctor, skipping days already marked
 * off. Idempotent: rows that already exist are left alone (ON CONFLICT DO NOTHING on
 * doctor + start), so it is safe to run on every startup or twice for the same week.
 * Returns the number of rows actually inserted.
 */
export async function generateWeek(db: Db, weekStart: string, tz: string): Promise<number> {
  const doctorRows = await db.select().from(doctors);
  const offRows = await db
    .select({ doctorId: doctorDaysOff.doctorId, date: doctorDaysOff.date })
    .from(doctorDaysOff)
    .where(and(gte(doctorDaysOff.date, weekStart), lte(doctorDaysOff.date, addDays(weekStart, 6))));

  const daysOffByDoctor = new Map<string, Set<string>>();
  for (const { doctorId, date } of offRows) {
    const set = daysOffByDoctor.get(doctorId) ?? new Set<string>();
    set.add(date);
    daysOffByDoctor.set(doctorId, set);
  }

  const rows = doctorRows.flatMap((doctor) =>
    generateSlotsForWeek(
      { id: doctor.id, shift: doctor.shift, workingDays: doctor.workingDays },
      weekStart,
      daysOffByDoctor.get(doctor.id) ?? new Set(),
      tz,
    ),
  );
  if (rows.length === 0) return 0;

  const inserted = await db
    .insert(slots)
    .values(rows)
    .onConflictDoNothing({ target: [slots.doctorId, slots.startsAt] })
    .returning({ id: slots.id });
  return inserted.length;
}

/** Keeps the rolling window filled, relative to `now` in the clinic's time zone. */
export async function ensureSlotWindow(db: Db, now: Date, tz: string): Promise<number> {
  const firstWeek = addDays(startOfClinicWeek(now, tz), -7);
  let created = 0;
  for (let week = 0; week < WINDOW_WEEKS; week++) {
    created += await generateWeek(db, addDays(firstWeek, week * 7), tz);
  }
  return created;
}
