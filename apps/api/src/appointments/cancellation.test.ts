import { randomUUID } from 'node:crypto';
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
import type { SlotRow } from '../db/schema';
import { bookSlot } from './booking';
import { cancelAppointment } from './cancellation';
import { getAppointmentDto } from './queries';

const NOW = new Date('2027-01-04T12:00:00Z');
const ONE_MINUTE_LATER = new Date(NOW.getTime() + 60_000);
const newIdempotencyKey = () => randomUUID();
const { db } = getTestDb();

type PatientUser = Awaited<ReturnType<typeof createPatientUser>>;

describe('cancellation', () => {
  let slot: SlotRow;
  let firstPatient: PatientUser;
  let secondPatient: PatientUser;

  async function bookForFirstPatient() {
    const { appointment } = await bookSlot(
      db,
      actorOf(firstPatient.user),
      { slotId: slot.id, idempotencyKey: newIdempotencyKey() },
      NOW,
    );

    return appointment;
  }

  beforeEach(async () => {
    await resetDb(db);
    const doctor = await createDoctor(db);
    slot = await createSlot(db, doctor.id, '2027-01-05T13:00:00Z');
    firstPatient = await createPatientUser(db);
    secondPatient = await createPatientUser(db);
  });

  it('B9: cancelling your own booking makes the slot available again', async () => {
    const appointment = await bookForFirstPatient();

    await cancelAppointment(db, actorOf(firstPatient.user), appointment.id, NOW);

    const availableSlotIds = (await listAvailableSlots(db, {}, NOW)).map(
      (availableSlot) => availableSlot.id,
    );
    expect(availableSlotIds).toContain(slot.id);
  });

  it('B10: cancelling an already-cancelled booking is rejected with no state change', async () => {
    const appointment = await bookForFirstPatient();
    const firstCancellation = await cancelAppointment(
      db,
      actorOf(firstPatient.user),
      appointment.id,
      NOW,
    );

    const secondCancellation = cancelAppointment(
      db,
      actorOf(firstPatient.user),
      appointment.id,
      ONE_MINUTE_LATER,
    );

    await expect(secondCancellation).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_CANCELLED',
    });
    const storedAppointment = await getAppointmentDto(db, appointment.id);
    expect(storedAppointment.cancelledAt).toBe(firstCancellation.cancelledAt);
  });

  it("B10: cancelling another patient's booking is rejected with no state change", async () => {
    const appointment = await bookForFirstPatient();

    const cancellationByOtherPatient = cancelAppointment(
      db,
      actorOf(secondPatient.user),
      appointment.id,
      NOW,
    );

    await expect(cancellationByOtherPatient).rejects.toMatchObject({
      status: 404,
      code: 'APPOINTMENT_NOT_FOUND',
    });
    const storedAppointment = await getAppointmentDto(db, appointment.id);
    expect(storedAppointment.status).toBe('confirmed');
  });
});
