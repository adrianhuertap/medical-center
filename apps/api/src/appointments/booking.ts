import type { AppointmentDto } from '@mc/shared';
import { and, eq } from 'drizzle-orm';
import { assertPatient, type Actor } from '../actor';
import type { Db } from '../db/client';
import { isUniqueViolation } from '../db/pg-errors';
import { appointments, doctorDaysOff, doctors, slots, type AppointmentRow } from '../db/schema';
import { AppError } from '../errors';
import { findByIdempotencyKey, getAppointmentDto } from './queries';

export interface BookingResult {
  appointment: AppointmentDto;
  /** True when this request repeated an earlier one (same key) and nothing new was created. */
  replayed: boolean;
}

/**
 * Answers a repeated booking request with the appointment the first request created. The same
 * key sent for a different slot is a client bug, not a retry, so it is rejected.
 */
async function replay(
  db: Db,
  earlierBooking: AppointmentRow,
  requestedSlotId: string,
): Promise<BookingResult> {
  if (earlierBooking.slotId !== requestedSlotId) {
    throw new AppError(
      422,
      'IDEMPOTENCY_KEY_REUSED',
      'This booking request was already used for a different slot.',
    );
  }

  const appointment = await getAppointmentDto(db, earlierBooking.id);

  return { appointment, replayed: true };
}

/**
 * Books a slot for the acting patient.
 *
 * Concurrency: the database decides. The partial unique index allows one confirmed appointment
 * per slot, so of several simultaneous requests exactly one insert succeeds and the others fail
 * with a unique violation, which becomes SLOT_TAKEN. No application-level lock is needed.
 *
 * Idempotency: the browser sends the same key on every retry of one booking attempt. A repeated
 * key for the same slot returns the original appointment (replayed), so a retry after a lost
 * response never shows the patient "slot taken" for a slot they actually hold.
 *
 * Day off: the doctor row is read FOR SHARE. Bookings share that lock with each other, but
 * marking a day off takes it FOR UPDATE, so a booking and a day-off for the same doctor are
 * serialized and a booking can never slip in while the day-off cancels appointments.
 */
export async function bookSlot(
  db: Db,
  actor: Actor,
  input: { slotId: string; idempotencyKey: string },
  now: Date,
): Promise<BookingResult> {
  assertPatient(actor);
  const { patientId } = actor;

  try {
    return await db.transaction(async (transaction) => {
      const [slot] = await transaction.select().from(slots).where(eq(slots.id, input.slotId));

      if (!slot) throw new AppError(404, 'SLOT_NOT_FOUND', 'This slot does not exist.');

      await transaction
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.id, slot.doctorId))
        .for('share');

      const earlierBooking = await findByIdempotencyKey(
        transaction,
        patientId,
        input.idempotencyKey,
      );

      if (earlierBooking) return replay(transaction, earlierBooking, input.slotId);

      if (slot.startsAt <= now) {
        throw new AppError(422, 'SLOT_IN_PAST', 'This slot has already started.');
      }

      const [dayOff] = await transaction
        .select({ date: doctorDaysOff.date })
        .from(doctorDaysOff)
        .where(
          and(eq(doctorDaysOff.doctorId, slot.doctorId), eq(doctorDaysOff.date, slot.localDate)),
        );

      if (dayOff) {
        throw new AppError(409, 'SLOT_UNAVAILABLE', 'The doctor is not available on this day.');
      }

      const [created] = await transaction
        .insert(appointments)
        .values({
          slotId: slot.id,
          patientId,
          status: 'confirmed',
          idempotencyKey: input.idempotencyKey,
          createdAt: now,
        })
        .returning({ id: appointments.id });

      if (!created) throw new Error('Insert returned no appointment');

      const appointment = await getAppointmentDto(transaction, created.id);

      return { appointment, replayed: false };
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;

    // The transaction has rolled back. A concurrent request either took the slot, or was this
    // same patient's identical request (double-click) that committed first: look outside it.
    const earlierBooking = await findByIdempotencyKey(db, patientId, input.idempotencyKey);

    if (earlierBooking) return replay(db, earlierBooking, input.slotId);

    throw new AppError(409, 'SLOT_TAKEN', 'This slot was just booked by someone else.');
  }
}
