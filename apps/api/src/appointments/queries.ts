import type { AppointmentDto } from '@mc/shared';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { appointments, doctors, slots, type AppointmentRow } from '../db/schema';
import { AppError } from '../errors';
import { toAppointmentDto } from './dto';

/** One appointment with its slot and doctor, in API shape. Not scoped to any patient. */
export async function getAppointmentDto(db: Db, id: string): Promise<AppointmentDto> {
  const [row] = await db
    .select({ appointment: appointments, slot: slots, doctor: doctors })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .innerJoin(doctors, eq(doctors.id, slots.doctorId))
    .where(eq(appointments.id, id));

  if (!row) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');

  return toAppointmentDto(row);
}

/** The appointment this patient already created with this idempotency key, if any. */
export async function findByIdempotencyKey(
  db: Db,
  patientId: string,
  idempotencyKey: string,
): Promise<AppointmentRow | undefined> {
  const [row] = await db
    .select()
    .from(appointments)
    .where(
      and(eq(appointments.patientId, patientId), eq(appointments.idempotencyKey, idempotencyKey)),
    );

  return row;
}
