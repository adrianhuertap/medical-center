import type { AdminAppointmentDto, AdminAppointmentsQuery, AppointmentDto } from '@mc/shared';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { assertAdmin, assertPatient, type Actor } from '../actor';
import type { Db } from '../db/client';
import { appointments, doctors, patients, slots, type AppointmentRow } from '../db/schema';
import { AppError } from '../errors';
import { toAdminAppointmentDto, toAppointmentDto } from './dto';

const APPOINTMENT_NOT_FOUND_MESSAGE = 'Appointment not found.';

/** Appointments joined with their slot and doctor, soonest first. */
function selectAppointmentsWhere(db: Db, condition: SQL | undefined) {
  return db
    .select({ appointment: appointments, slot: slots, doctor: doctors })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .innerJoin(doctors, eq(doctors.id, slots.doctorId))
    .where(condition)
    .orderBy(asc(slots.startsAt), asc(doctors.fullName));
}

/** One appointment with its slot and doctor, in API shape. Not scoped to any patient. */
export async function getAppointmentDto(db: Db, id: string): Promise<AppointmentDto> {
  const [row] = await selectAppointmentsWhere(db, eq(appointments.id, id));

  if (!row) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', APPOINTMENT_NOT_FOUND_MESSAGE);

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

/**
 * One of the acting patient's own appointments. Another patient's appointment answers exactly
 * like a missing one (404), so ids cannot be probed to learn that an appointment exists.
 */
export async function getMyAppointment(db: Db, actor: Actor, id: string): Promise<AppointmentDto> {
  assertPatient(actor);

  const [row] = await selectAppointmentsWhere(
    db,
    and(eq(appointments.id, id), eq(appointments.patientId, actor.patientId)),
  );

  if (!row) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', APPOINTMENT_NOT_FOUND_MESSAGE);

  return toAppointmentDto(row);
}

/** All of the acting patient's appointments (any status), soonest first. */
export async function listMyAppointments(db: Db, actor: Actor): Promise<AppointmentDto[]> {
  assertPatient(actor);

  const rows = await selectAppointmentsWhere(db, eq(appointments.patientId, actor.patientId));

  return rows.map(toAppointmentDto);
}

/** Every patient's appointments for the clinic admin, optionally filtered by date, doctor, status. */
export async function listAllAppointments(
  db: Db,
  actor: Actor,
  filters: AdminAppointmentsQuery,
): Promise<AdminAppointmentDto[]> {
  assertAdmin(actor);

  const conditions: SQL[] = [];
  if (filters.date) conditions.push(eq(slots.localDate, filters.date));
  if (filters.doctorId) conditions.push(eq(slots.doctorId, filters.doctorId));
  if (filters.status) conditions.push(eq(appointments.status, filters.status));

  const rows = await db
    .select({ appointment: appointments, slot: slots, doctor: doctors, patient: patients })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .innerJoin(doctors, eq(doctors.id, slots.doctorId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(...conditions))
    .orderBy(asc(slots.startsAt), asc(doctors.fullName));

  return rows.map(toAdminAppointmentDto);
}
