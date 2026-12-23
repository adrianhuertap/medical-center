import type { AppointmentDto } from '@mc/shared';
import { and, eq } from 'drizzle-orm';
import { assertPatient, type Actor } from '../actor';
import type { Db } from '../db/client';
import { appointments, slots } from '../db/schema';
import { AppError } from '../errors';
import { getAppointmentDto } from './queries';

function alreadyCancelled(): AppError {
  return new AppError(409, 'ALREADY_CANCELLED', 'This appointment is already cancelled.');
}

/**
 * Cancels one of the acting patient's own upcoming appointments. The appointment row is kept
 * (status `cancelled`, with who and when) and the slot becomes bookable again, because the
 * one-booking-per-slot rule only counts confirmed appointments.
 *
 * The final UPDATE only matches a still-confirmed appointment, so if a concurrent request
 * cancelled it first (the patient in another tab, or a doctor's day off), this one reports
 * ALREADY_CANCELLED instead of overwriting who cancelled it and when.
 */
export async function cancelAppointment(
  db: Db,
  actor: Actor,
  appointmentId: string,
  now: Date,
): Promise<AppointmentDto> {
  assertPatient(actor);
  const ownAppointment = and(
    eq(appointments.id, appointmentId),
    eq(appointments.patientId, actor.patientId),
  );

  const [current] = await db
    .select({ status: appointments.status, startsAt: slots.startsAt })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .where(ownAppointment);

  // Someone else's appointment answers exactly like a missing one, so ids cannot be probed.
  if (!current) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  if (current.status === 'cancelled') throw alreadyCancelled();
  if (current.startsAt <= now) {
    throw new AppError(422, 'APPOINTMENT_IN_PAST', 'This appointment has already started.');
  }

  const [cancelled] = await db
    .update(appointments)
    .set({
      status: 'cancelled',
      cancelledAt: now,
      cancelledBy: actor.userId,
      cancellationReason: 'patient_cancelled',
    })
    .where(and(ownAppointment, eq(appointments.status, 'confirmed')))
    .returning({ id: appointments.id });

  if (!cancelled) throw alreadyCancelled();

  return getAppointmentDto(db, cancelled.id);
}
