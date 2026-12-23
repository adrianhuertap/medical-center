import type { AffectedAppointmentDto, DayOffPreviewResponse, MarkDayOffResponse } from '@mc/shared';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { assertAdmin, type Actor } from '../actor';
import type { Db } from '../db/client';
import {
  appointments,
  doctorDaysOff,
  doctors,
  patients,
  slots,
  type DoctorRow,
} from '../db/schema';
import { toDoctorDto } from '../doctors/dto';
import { AppError } from '../errors';
import { isoWeekday, toClinicDate } from '../schedule/clinic-time';

interface DayOffInput {
  doctorId: string;
  date: string;
}

async function findDoctor(db: Db, doctorId: string): Promise<DoctorRow> {
  const [doctor] = await db.select().from(doctors).where(eq(doctors.id, doctorId));

  if (!doctor) throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor not found.');

  return doctor;
}

/**
 * A day off can be today or later (a doctor calling in sick is the common case), and only on
 * a day the doctor normally works. "Today" is the clinic's date, not the server's.
 */
function assertDayCanBeTakenOff(doctor: DoctorRow, date: string, now: Date, timeZone: string) {
  if (date < toClinicDate(now, timeZone)) {
    throw new AppError(422, 'DATE_IN_PAST', 'A day off cannot be set for a past date.');
  }

  if (!doctor.workingDays.includes(isoWeekday(date))) {
    throw new AppError(422, 'NOT_A_WORKING_DAY', 'The doctor does not work on this day.');
  }
}

async function isAlreadyOff(db: Db, doctorId: string, date: string): Promise<boolean> {
  const matchingDaysOff = await db.$count(
    doctorDaysOff,
    and(eq(doctorDaysOff.doctorId, doctorId), eq(doctorDaysOff.date, date)),
  );

  return matchingDaysOff > 0;
}

/**
 * The confirmed appointments a day off would cancel: that doctor, that clinic date, and not
 * started yet (on a same-day call-in, appointments already under way are left alone).
 */
async function findAffectedAppointments(
  db: Db,
  doctorId: string,
  date: string,
  now: Date,
): Promise<AffectedAppointmentDto[]> {
  const rows = await db
    .select({
      appointmentId: appointments.id,
      startsAt: slots.startsAt,
      fullName: patients.fullName,
      email: patients.email,
      phone: patients.phone,
    })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(
      and(
        eq(slots.doctorId, doctorId),
        eq(slots.localDate, date),
        eq(appointments.status, 'confirmed'),
        gt(slots.startsAt, now),
      ),
    )
    .orderBy(asc(slots.startsAt));

  return rows.map((row) => ({
    appointmentId: row.appointmentId,
    startsAt: row.startsAt.toISOString(),
    patient: { fullName: row.fullName, email: row.email, phone: row.phone },
  }));
}

/** What marking this day off would do, so the admin can review it before confirming. */
export async function previewDayOff(
  db: Db,
  actor: Actor,
  input: DayOffInput,
  now: Date,
  timeZone: string,
): Promise<DayOffPreviewResponse> {
  assertAdmin(actor);
  const doctor = await findDoctor(db, input.doctorId);
  assertDayCanBeTakenOff(doctor, input.date, now, timeZone);

  const alreadyOff = await isAlreadyOff(db, doctor.id, input.date);
  const affected = await findAffectedAppointments(db, doctor.id, input.date, now);

  return { doctor: toDoctorDto(doctor), date: input.date, alreadyOff, affected };
}

/**
 * Marks a doctor's day off and cancels the confirmed appointments on it, all in one
 * transaction: either the day off and every cancellation are saved, or nothing is.
 *
 * The doctor row is locked FOR UPDATE. Bookings take the same row FOR SHARE, so this waits for
 * bookings already in progress and holds new ones back until it commits; after that the day
 * off makes those slots unbookable.
 *
 * `expectedAppointmentIds` are the appointments the admin saw in the preview. If anything was
 * booked since, nothing is written and the admin gets the current list to review
 * (DAY_OFF_IMPACT_CHANGED). Appointments they saw that were cancelled meanwhile are fine.
 */
export async function markDayOff(
  db: Db,
  actor: Actor,
  input: DayOffInput & { expectedAppointmentIds: string[] },
  now: Date,
  timeZone: string,
): Promise<MarkDayOffResponse> {
  assertAdmin(actor);
  const doctor = await findDoctor(db, input.doctorId);
  assertDayCanBeTakenOff(doctor, input.date, now, timeZone);

  return db.transaction(async (transaction) => {
    await transaction
      .select({ id: doctors.id })
      .from(doctors)
      .where(eq(doctors.id, doctor.id))
      .for('update');

    if (await isAlreadyOff(transaction, doctor.id, input.date)) {
      throw new AppError(409, 'DAY_OFF_EXISTS', 'This doctor is already off on this date.');
    }

    const affected = await findAffectedAppointments(transaction, doctor.id, input.date, now);
    const seenInPreview = new Set(input.expectedAppointmentIds);
    const bookedSincePreview = affected.filter(
      (affectedAppointment) => !seenInPreview.has(affectedAppointment.appointmentId),
    );

    if (bookedSincePreview.length > 0) {
      throw new AppError(
        409,
        'DAY_OFF_IMPACT_CHANGED',
        'New appointments were booked since the preview. Review the updated list and confirm again.',
        { affected },
      );
    }

    await transaction.insert(doctorDaysOff).values({
      doctorId: doctor.id,
      date: input.date,
      createdBy: actor.userId,
      createdAt: now,
    });

    const affectedIds = affected.map((affectedAppointment) => affectedAppointment.appointmentId);
    const cancelledRows =
      affectedIds.length === 0
        ? []
        : await transaction
            .update(appointments)
            .set({
              status: 'cancelled',
              cancelledAt: now,
              cancelledBy: actor.userId,
              cancellationReason: 'doctor_day_off',
            })
            .where(and(inArray(appointments.id, affectedIds), eq(appointments.status, 'confirmed')))
            .returning({ id: appointments.id });

    // A patient may cancel one of these in the meantime; report only what this call cancelled.
    const cancelledIds = new Set(cancelledRows.map((row) => row.id));
    const cancelled = affected.filter((affectedAppointment) =>
      cancelledIds.has(affectedAppointment.appointmentId),
    );

    return { dayOff: { doctorId: doctor.id, date: input.date }, cancelled };
  });
}
