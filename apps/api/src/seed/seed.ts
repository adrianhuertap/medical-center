import bcrypt from 'bcryptjs';
import { and, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  appointments,
  doctors,
  patients,
  slots,
  users,
  type DoctorRow,
  type PatientRow,
  type SlotRow,
} from '../db/schema';
import { addDays, clinicInstant, startOfClinicWeek } from '../schedule/clinic-time';
import { ensureSlotWindow } from '../schedule/slot-window';
import { deriveDoctorSeeds, deriveSeedBookings, loadSeedFile, type SeedBooking } from './derive';

/** Password of every demo account (documented in the README; demo data only). */
export const DEMO_PASSWORD = 'Clinic2026!';

const DEMO_ADMIN_EMAIL = 'admin@clinic.test';

const DEMO_PATIENTS = ['One', 'Two', 'Three', 'Four'].map((numberWord, index) => ({
  fullName: `Patient ${numberWord}`,
  email: `patient${index + 1}@clinic.test`,
  phone: `+1-555-010${index + 1}`,
  medicalId: `MC-000${index + 1}`,
}));

const BCRYPT_COST = 10;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Arbitrary constant key so concurrent seeders (e.g. two instances starting) take turns. */
const SEED_LOCK_KEY = 4_204_201;

type NewAppointment = typeof appointments.$inferInsert;

interface SeedOptions {
  now: Date;
  timeZone: string;
}

export async function truncateAllTables(db: Db): Promise<void> {
  await db.execute(
    sql`TRUNCATE appointments, doctor_days_off, slots, doctors, users, patients RESTART IDENTITY CASCADE`,
  );
}

function slotLookupKey(doctorId: string, startsAt: Date): string {
  return `${doctorId}|${startsAt.getTime()}`;
}

function byStartTime(left: SlotRow, right: SlotRow): number {
  return left.startsAt.getTime() - right.startsAt.getTime();
}

/** The seed file's bookings, re-dated to the same weekday and hour next week. Patients take turns. */
function upcomingAppointments(
  seedBookings: SeedBooking[],
  context: {
    nextWeekStart: string;
    now: Date;
    timeZone: string;
    patientRows: PatientRow[];
    doctorIdByExternalRef: Map<string, string>;
    slotByLookupKey: Map<string, SlotRow>;
  },
): NewAppointment[] {
  return seedBookings.map((booking, index) => {
    const doctorId = context.doctorIdByExternalRef.get(booking.externalRef);
    const date = addDays(context.nextWeekStart, booking.isoWeekday - 1);
    const startsAt = clinicInstant(date, booking.hour, context.timeZone);
    const slot = doctorId
      ? context.slotByLookupKey.get(slotLookupKey(doctorId, startsAt))
      : undefined;
    const patient = context.patientRows[index % context.patientRows.length];

    if (!slot || !patient) {
      throw new Error(
        `No slot for seed booking ${booking.externalRef} on ${date} at ${booking.hour}:00`,
      );
    }

    return { slotId: slot.id, patientId: patient.id, status: 'confirmed', createdAt: context.now };
  });
}

/**
 * Last week's history: patient n attended doctor n's first slot of the week and cancelled the
 * second one themselves, so the "Past" and "Cancelled" lists have data.
 */
function pastAppointments(context: {
  patientRows: PatientRow[];
  doctorRows: DoctorRow[];
  lastWeekSlots: SlotRow[];
  userIdByPatientId: Map<string | null, string>;
}): NewAppointment[] {
  return context.patientRows.flatMap((patient, index) => {
    const doctor = context.doctorRows[index];
    const doctorSlots = doctor
      ? context.lastWeekSlots.filter((slot) => slot.doctorId === doctor.id).sort(byStartTime)
      : [];
    const [attendedSlot, cancelledSlot] = doctorSlots;

    if (!attendedSlot || !cancelledSlot) {
      throw new Error(`Doctor ${doctor?.externalRef} has fewer than 2 slots last week`);
    }

    const threeDaysBefore = (slot: SlotRow) => new Date(slot.startsAt.getTime() - 3 * DAY_MS);
    return [
      {
        slotId: attendedSlot.id,
        patientId: patient.id,
        status: 'confirmed',
        createdAt: threeDaysBefore(attendedSlot),
      },
      {
        slotId: cancelledSlot.id,
        patientId: patient.id,
        status: 'cancelled',
        createdAt: threeDaysBefore(cancelledSlot),
        cancelledAt: new Date(cancelledSlot.startsAt.getTime() - DAY_MS),
        cancelledBy: context.userIdByPatientId.get(patient.id) ?? null,
        cancellationReason: 'patient_cancelled',
      },
    ];
  });
}

/**
 * Inserts the demo data in one transaction: 4 patients with accounts, 1 admin, the 8 doctors
 * from the seed file, the rolling slot window, the file's 22 bookings moved to next week, and
 * per patient one past appointment and one cancelled appointment in the previous week, so
 * every list in the patient view has data.
 */
export async function seedDatabase(db: Db, options: SeedOptions): Promise<void> {
  const { now, timeZone } = options;
  const seedFile = loadSeedFile();
  const doctorSeeds = deriveDoctorSeeds(seedFile);
  const seedBookings = deriveSeedBookings(seedFile);
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_COST);

  await db.transaction(async (transaction) => {
    const insertedPatients = await transaction.insert(patients).values(DEMO_PATIENTS).returning();
    const patientRows = insertedPatients.sort((left, right) =>
      left.medicalId.localeCompare(right.medicalId),
    );

    const patientUsers = await transaction
      .insert(users)
      .values(
        patientRows.map((patient) => ({
          email: patient.email,
          passwordHash,
          role: 'patient' as const,
          patientId: patient.id,
        })),
      )
      .returning();
    await transaction
      .insert(users)
      .values({ email: DEMO_ADMIN_EMAIL, passwordHash, role: 'admin' });
    const userIdByPatientId = new Map(patientUsers.map((user) => [user.patientId, user.id]));

    const insertedDoctors = await transaction.insert(doctors).values(doctorSeeds).returning();
    const doctorRows = insertedDoctors.sort((left, right) =>
      left.externalRef.localeCompare(right.externalRef),
    );
    const doctorIdByExternalRef = new Map(
      doctorRows.map((doctor) => [doctor.externalRef, doctor.id]),
    );

    await ensureSlotWindow(transaction, now, timeZone);

    const thisWeekStart = startOfClinicWeek(now, timeZone);
    const lastWeekStart = addDays(thisWeekStart, -7);
    const nextWeekStart = addDays(thisWeekStart, 7);
    const nearbySlots = await transaction
      .select()
      .from(slots)
      .where(
        and(gte(slots.localDate, lastWeekStart), lte(slots.localDate, addDays(nextWeekStart, 6))),
      );
    const slotByLookupKey = new Map(
      nearbySlots.map((slot) => [slotLookupKey(slot.doctorId, slot.startsAt), slot]),
    );
    const lastWeekSlots = nearbySlots.filter((slot) => slot.localDate < thisWeekStart);

    await transaction.insert(appointments).values([
      ...upcomingAppointments(seedBookings, {
        nextWeekStart,
        now,
        timeZone,
        patientRows,
        doctorIdByExternalRef,
        slotByLookupKey,
      }),
      ...pastAppointments({ patientRows, doctorRows, lastWeekSlots, userIdByPatientId }),
    ]);
  });
}

/**
 * Seeds only an empty database (no users yet). Returns true when it seeded. Holds an advisory
 * lock for the check-then-insert, so two processes starting together cannot both seed.
 */
export async function seedIfEmpty(db: Db, options: SeedOptions): Promise<boolean> {
  return db.transaction(async (transaction) => {
    await transaction.execute(sql`SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY})`);

    const existingUsers = await transaction.$count(users);
    if (existingUsers > 0) return false;

    await seedDatabase(transaction, options);

    return true;
  });
}
