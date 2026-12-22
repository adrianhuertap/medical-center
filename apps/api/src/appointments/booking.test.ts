import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { actorOf } from '../../test/helpers/actors';
import {
  createDoctor,
  createPatientUser,
  createSlot,
  getTestDb,
  resetDb,
} from '../../test/helpers/db';
import { listAvailableSlots } from '../availability/service';
import type { Db } from '../db/client';
import { appointments, type SlotRow } from '../db/schema';
import { bookSlot } from './booking';

const NOW = new Date('2027-01-04T12:00:00Z');
const PATIENT_COUNT = 10;
const newIdempotencyKey = () => randomUUID();
const { db } = getTestDb();

type PatientUser = Awaited<ReturnType<typeof createPatientUser>>;

function countAppointments(database: Db, slotId: string): Promise<number> {
  return database.$count(appointments, eq(appointments.slotId, slotId));
}

describe('booking', () => {
  let slot: SlotRow;
  let patients: PatientUser[];
  let firstPatient: PatientUser;
  let secondPatient: PatientUser;

  beforeEach(async () => {
    await resetDb(db);
    const doctor = await createDoctor(db);
    slot = await createSlot(db, doctor.id, '2027-01-05T13:00:00Z');
    patients = [];
    for (let index = 0; index < PATIENT_COUNT; index++) {
      patients.push(await createPatientUser(db));
    }
    [firstPatient, secondPatient] = patients as [PatientUser, PatientUser];
  });

  it('B5: booking an available slot creates it and the slot is no longer available', async () => {
    const booking = await bookSlot(
      db,
      actorOf(firstPatient.user),
      { slotId: slot.id, idempotencyKey: newIdempotencyKey() },
      NOW,
    );

    expect(booking.appointment.status).toBe('confirmed');
    const availableSlotIds = (await listAvailableSlots(db, {}, NOW)).map(
      (availableSlot) => availableSlot.id,
    );
    expect(availableSlotIds).not.toContain(slot.id);
  });

  it('B6: booking an already-booked slot is rejected with a conflict and no second booking exists', async () => {
    await bookSlot(
      db,
      actorOf(firstPatient.user),
      { slotId: slot.id, idempotencyKey: newIdempotencyKey() },
      NOW,
    );

    const secondBooking = bookSlot(
      db,
      actorOf(secondPatient.user),
      { slotId: slot.id, idempotencyKey: newIdempotencyKey() },
      NOW,
    );

    await expect(secondBooking).rejects.toMatchObject({ status: 409, code: 'SLOT_TAKEN' });
    expect(await countAppointments(db, slot.id)).toBe(1);
  });

  it('B7: of N parallel bookings for the same slot exactly one succeeds and N-1 get a conflict', async () => {
    const outcomes = await Promise.allSettled(
      patients.map((patient) =>
        bookSlot(
          db,
          actorOf(patient.user),
          { slotId: slot.id, idempotencyKey: newIdempotencyKey() },
          NOW,
        ),
      ),
    );

    const succeeded = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(PATIENT_COUNT - 1);
    expect(rejected.every((outcome) => outcome.reason.code === 'SLOT_TAKEN')).toBe(true);
    expect(await countAppointments(db, slot.id)).toBe(1);
  });

  it('B8: repeating the same booking request (retry or double-click) creates no second booking', async () => {
    const idempotencyKey = newIdempotencyKey();
    const sameRequest = () =>
      bookSlot(db, actorOf(firstPatient.user), { slotId: slot.id, idempotencyKey }, NOW);

    const [firstClick, secondClick] = await Promise.all([sameRequest(), sameRequest()]);
    const retry = await sameRequest();

    const appointmentIds = new Set([
      firstClick.appointment.id,
      secondClick.appointment.id,
      retry.appointment.id,
    ]);
    expect(appointmentIds.size).toBe(1);
    expect(retry.appointment).toEqual(firstClick.appointment);
    expect(await countAppointments(db, slot.id)).toBe(1);
  });
});
