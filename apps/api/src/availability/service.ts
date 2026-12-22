import type { AvailableSlotsQuery, SlotDto } from '@mc/shared';
import { and, asc, eq, gt, notExists, sql, type SQL } from 'drizzle-orm';
import { toSlotDto } from '../appointments/dto';
import type { Db } from '../db/client';
import { appointments, doctorDaysOff, doctors, slots } from '../db/schema';

/**
 * Slots a patient can book right now: not started yet, not held by a confirmed appointment,
 * and not on a day the doctor has off. Optional filters (specialty, doctor, clinic date) are
 * combined with AND. Ordered by start time, then doctor name.
 */
export async function listAvailableSlots(
  db: Db,
  filters: AvailableSlotsQuery,
  now: Date,
): Promise<SlotDto[]> {
  const conditions: SQL[] = [
    gt(slots.startsAt, now),
    notExists(
      db
        .select({ found: sql`1` })
        .from(appointments)
        .where(and(eq(appointments.slotId, slots.id), eq(appointments.status, 'confirmed'))),
    ),
    notExists(
      db
        .select({ found: sql`1` })
        .from(doctorDaysOff)
        .where(
          and(eq(doctorDaysOff.doctorId, slots.doctorId), eq(doctorDaysOff.date, slots.localDate)),
        ),
    ),
  ];
  if (filters.specialty) conditions.push(eq(doctors.specialty, filters.specialty));
  if (filters.doctorId) conditions.push(eq(slots.doctorId, filters.doctorId));
  if (filters.date) conditions.push(eq(slots.localDate, filters.date));

  const rows = await db
    .select({ slot: slots, doctor: doctors })
    .from(slots)
    .innerJoin(doctors, eq(doctors.id, slots.doctorId))
    .where(and(...conditions))
    .orderBy(asc(slots.startsAt), asc(doctors.fullName));
  return rows.map(toSlotDto);
}
