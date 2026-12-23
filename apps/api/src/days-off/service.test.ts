import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { actorOf } from '../../test/helpers/actors';
import {
  createAdminUser,
  createDoctor,
  createPatientUser,
  createSlot,
  dayOffExists,
  getTestDb,
  resetDb,
} from '../../test/helpers/db';
import type { Actor } from '../actor';
import { bookSlot } from '../appointments/booking';
import { listAvailableSlots } from '../availability/service';
import type { Db } from '../db/client';
import { appointments, slots, type DoctorRow } from '../db/schema';
import { markDayOff, previewDayOff } from './service';

const NOW = new Date('2027-01-04T12:00:00Z'); // Monday 07:00 at the clinic
const CLINIC_TIME_ZONE = 'America/New_York';
const DAY_OFF_DATE = '2027-01-06'; // Wednesday
const { db, pool } = getTestDb();

type PatientUser = Awaited<ReturnType<typeof createPatientUser>>;

/** Statuses of the appointments on a clinic date, earliest slot first. */
async function statusesOn(database: Db, localDate: string): Promise<string[]> {
  const rows = await database
    .select({ status: appointments.status })
    .from(appointments)
    .innerJoin(slots, eq(slots.id, appointments.slotId))
    .where(eq(slots.localDate, localDate))
    .orderBy(asc(slots.startsAt));

  return rows.map((row) => row.status);
}

describe('B11: day off for a doctor with confirmed bookings', () => {
  let admin: Actor;
  let doctor: DoctorRow;
  let firstPatient: PatientUser;
  let secondPatient: PatientUser;

  async function previewedAppointmentIds(): Promise<string[]> {
    const preview = await previewDayOff(
      db,
      admin,
      { doctorId: doctor.id, date: DAY_OFF_DATE },
      NOW,
      CLINIC_TIME_ZONE,
    );

    return preview.affected.map((affectedAppointment) => affectedAppointment.appointmentId);
  }

  beforeEach(async () => {
    await resetDb(db);
    admin = actorOf(await createAdminUser(db));
    doctor = await createDoctor(db, { shift: 'morning', workingDays: [1, 2, 3, 4, 5] });
    firstPatient = await createPatientUser(db);
    secondPatient = await createPatientUser(db);

    const eightAmSlot = await createSlot(db, doctor.id, '2027-01-06T13:00:00Z');
    const tenAmSlot = await createSlot(db, doctor.id, '2027-01-06T15:00:00Z');
    await bookSlot(
      db,
      actorOf(firstPatient.user),
      { slotId: eightAmSlot.id, idempotencyKey: randomUUID() },
      NOW,
    );
    await bookSlot(
      db,
      actorOf(secondPatient.user),
      { slotId: tenAmSlot.id, idempotencyKey: randomUUID() },
      NOW,
    );
  });

  it('cancels the bookings and reports them', async () => {
    const appointmentIds = await previewedAppointmentIds();
    expect(appointmentIds).toHaveLength(2);

    const result = await markDayOff(
      db,
      admin,
      { doctorId: doctor.id, date: DAY_OFF_DATE, expectedAppointmentIds: appointmentIds },
      NOW,
      CLINIC_TIME_ZONE,
    );

    expect(result.cancelled.map((cancelled) => cancelled.appointmentId)).toEqual(appointmentIds);
    expect(result.cancelled.map((cancelled) => cancelled.patient.email)).toEqual([
      firstPatient.user.email,
      secondPatient.user.email,
    ]);
    expect(await dayOffExists(db, doctor.id, DAY_OFF_DATE)).toBe(true);
    expect(await statusesOn(db, DAY_OFF_DATE)).toEqual(['cancelled', 'cancelled']);
    expect(await listAvailableSlots(db, { date: DAY_OFF_DATE }, NOW)).toHaveLength(0);
  });

  it('is all-or-nothing: if cancelling fails, the day off is not recorded either', async () => {
    const appointmentIds = await previewedAppointmentIds();
    // Make the database reject the day-off cancellation, after the day off itself was inserted.
    await pool.query(`
      CREATE OR REPLACE FUNCTION test_fail_cancel() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced failure'; END $$`);
    await pool.query(`
      CREATE OR REPLACE TRIGGER test_fail_cancel BEFORE UPDATE ON appointments FOR EACH ROW
      WHEN (NEW.cancellation_reason = 'doctor_day_off') EXECUTE FUNCTION test_fail_cancel()`);

    try {
      const dayOffAttempt = markDayOff(
        db,
        admin,
        { doctorId: doctor.id, date: DAY_OFF_DATE, expectedAppointmentIds: appointmentIds },
        NOW,
        CLINIC_TIME_ZONE,
      );

      await expect(dayOffAttempt).rejects.toThrow();
      expect(await dayOffExists(db, doctor.id, DAY_OFF_DATE)).toBe(false);
      expect(await statusesOn(db, DAY_OFF_DATE)).toEqual(['confirmed', 'confirmed']);
    } finally {
      await pool.query(
        'DROP TRIGGER IF EXISTS test_fail_cancel ON appointments; DROP FUNCTION IF EXISTS test_fail_cancel()',
      );
    }
  });
});
