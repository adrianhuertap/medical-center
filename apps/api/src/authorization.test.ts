import { randomUUID } from 'node:crypto';
import type { AppointmentDto } from '@mc/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { actorOf } from '../test/helpers/actors';
import {
  createDoctor,
  createPatientUser,
  createSlot,
  dayOffExists,
  getTestDb,
  resetDb,
} from '../test/helpers/db';
import { bookSlot } from './appointments/booking';
import { getMyAppointment, listAllAppointments, listMyAppointments } from './appointments/queries';
import type { DoctorRow } from './db/schema';
import { markDayOff } from './days-off/service';

const NOW = new Date('2027-01-04T12:00:00Z');
const CLINIC_TIME_ZONE = 'America/New_York';
const WORKING_DATE = '2027-01-06'; // Wednesday
const { db } = getTestDb();

type PatientUser = Awaited<ReturnType<typeof createPatientUser>>;

describe('authorization', () => {
  let doctor: DoctorRow;
  let firstPatient: PatientUser;
  let secondPatient: PatientUser;
  let firstPatientAppointment: AppointmentDto;

  beforeEach(async () => {
    await resetDb(db);
    doctor = await createDoctor(db, { shift: 'morning', workingDays: [1, 2, 3, 4, 5] });
    firstPatient = await createPatientUser(db);
    secondPatient = await createPatientUser(db);
    const slot = await createSlot(db, doctor.id, '2027-01-06T13:00:00Z');

    const booking = await bookSlot(
      db,
      actorOf(firstPatient.user),
      { slotId: slot.id, idempotencyKey: randomUUID() },
      NOW,
    );
    firstPatientAppointment = booking.appointment;
  });

  it('B12: a patient calling an admin operation is rejected with 403', async () => {
    const patient = actorOf(firstPatient.user);

    await expect(listAllAppointments(db, patient, {})).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    await expect(
      markDayOff(
        db,
        patient,
        { doctorId: doctor.id, date: WORKING_DATE, expectedAppointmentIds: [] },
        NOW,
        CLINIC_TIME_ZONE,
      ),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(await dayOffExists(db, doctor.id, WORKING_DATE)).toBe(false);
  });

  it("B12: a patient reading another patient's appointment is rejected with 404", async () => {
    const otherPatient = actorOf(secondPatient.user);

    await expect(
      getMyAppointment(db, otherPatient, firstPatientAppointment.id),
    ).rejects.toMatchObject({ status: 404, code: 'APPOINTMENT_NOT_FOUND' });
    const visibleAppointmentIds = (await listMyAppointments(db, otherPatient)).map(
      (appointment) => appointment.id,
    );
    expect(visibleAppointmentIds).not.toContain(firstPatientAppointment.id);
  });
});
