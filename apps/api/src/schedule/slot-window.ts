import { and, gte, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import { doctorDaysOff, doctors, slots } from '../db/schema';
import { addDays, startOfClinicWeek } from './clinic-time';
import { generateSlotsForWeek } from './generate-slots';

/** Weeks kept materialized: the previous week, the current week and the next three. */
const WINDOW_WEEKS = 5;

async function daysOffByDoctorForWeek(
  db: Db,
  weekStart: string,
): Promise<Map<string, Set<string>>> {
  const dayOffRows = await db
    .select({ doctorId: doctorDaysOff.doctorId, date: doctorDaysOff.date })
    .from(doctorDaysOff)
    .where(and(gte(doctorDaysOff.date, weekStart), lte(doctorDaysOff.date, addDays(weekStart, 6))));

  const daysOffByDoctor = new Map<string, Set<string>>();
  for (const { doctorId, date } of dayOffRows) {
    const doctorDays = daysOffByDoctor.get(doctorId) ?? new Set<string>();
    doctorDays.add(date);
    daysOffByDoctor.set(doctorId, doctorDays);
  }

  return daysOffByDoctor;
}

/**
 * Materializes one Monday-start week of slots for every doctor, skipping days already marked
 * off. Idempotent: rows that already exist are left alone (ON CONFLICT DO NOTHING on
 * doctor + start), so it is safe to run on every startup or twice for the same week.
 * Returns the number of rows actually inserted.
 */
export async function generateWeek(db: Db, weekStart: string, timeZone: string): Promise<number> {
  const doctorRows = await db.select().from(doctors);
  const daysOffByDoctor = await daysOffByDoctorForWeek(db, weekStart);

  const generatedSlots = doctorRows.flatMap((doctor) =>
    generateSlotsForWeek(
      { id: doctor.id, shift: doctor.shift, workingDays: doctor.workingDays },
      weekStart,
      daysOffByDoctor.get(doctor.id) ?? new Set(),
      timeZone,
    ),
  );
  if (generatedSlots.length === 0) return 0;

  const insertedSlots = await db
    .insert(slots)
    .values(generatedSlots)
    .onConflictDoNothing({ target: [slots.doctorId, slots.startsAt] })
    .returning({ id: slots.id });

  return insertedSlots.length;
}

/** Keeps the rolling window filled, relative to `now` in the clinic's time zone. */
export async function ensureSlotWindow(db: Db, now: Date, timeZone: string): Promise<number> {
  const firstWeekStart = addDays(startOfClinicWeek(now, timeZone), -7);

  let createdCount = 0;
  for (let weekIndex = 0; weekIndex < WINDOW_WEEKS; weekIndex++) {
    createdCount += await generateWeek(db, addDays(firstWeekStart, weekIndex * 7), timeZone);
  }

  return createdCount;
}
