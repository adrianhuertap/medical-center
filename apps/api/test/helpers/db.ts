import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { createDb, type Db } from '../../src/db/client';
import {
  appointments,
  doctorDaysOff,
  doctors,
  patients,
  slots,
  users,
  type AppointmentRow,
  type DoctorRow,
  type PatientRow,
  type SlotRow,
  type UserRow,
} from '../../src/db/schema';
import { toClinicDate } from '../../src/schedule/clinic-time';
import type { Shift } from '../../src/schedule/generate-slots';
import { truncateAllTables } from '../../src/seed/seed';

const HOUR_MS = 60 * 60 * 1000;

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Locally, run `npm run setup` (it creates apps/api/.env).',
    );
  }
  return url;
}

let instance: { db: Db; pool: pg.Pool } | undefined;

/** One shared pool per test worker; `max: 20` leaves room for concurrent-booking tests. */
export function getTestDb(): { db: Db; pool: pg.Pool } {
  instance ??= createDb(testDatabaseUrl(), { max: 20 });
  return instance;
}

export async function resetDb(db: Db): Promise<void> {
  await truncateAllTables(db);
}

export async function dayOffExists(db: Db, doctorId: string, date: string): Promise<boolean> {
  const matchingDaysOff = await db.$count(
    doctorDaysOff,
    and(eq(doctorDaysOff.doctorId, doctorId), eq(doctorDaysOff.date, date)),
  );

  return matchingDaysOff > 0;
}

function firstRow<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error('Expected the insert to return a row');
  return row;
}

let sequence = 0;
const uniqueSuffix = () => `${++sequence}-${randomUUID().slice(0, 8)}`;

let passwordHash: string | undefined;
// Low cost factor: tests never log in through bcrypt-heavy paths, they only need a valid hash.
const testPasswordHash = () => (passwordHash ??= bcrypt.hashSync('test-password', 4));

export async function createDoctor(
  db: Db,
  overrides: Partial<{
    externalRef: string;
    fullName: string;
    specialty: string;
    shift: Shift;
    workingDays: number[];
  }> = {},
): Promise<DoctorRow> {
  return firstRow(
    await db
      .insert(doctors)
      .values({
        externalRef: overrides.externalRef ?? `doc-${uniqueSuffix()}`,
        fullName: overrides.fullName ?? 'Dr. Test Doctor',
        specialty: overrides.specialty ?? 'Cardiology',
        shift: overrides.shift ?? 'morning',
        workingDays: overrides.workingDays ?? [1, 2, 3, 4, 5, 6],
      })
      .returning(),
  );
}

export async function createPatientUser(
  db: Db,
  overrides: Partial<{ fullName: string; email: string }> = {},
): Promise<{ patient: PatientRow; user: UserRow }> {
  const suffix = uniqueSuffix();
  const email = (overrides.email ?? `patient-${suffix}@test.local`).toLowerCase();
  const patient = firstRow(
    await db
      .insert(patients)
      .values({
        fullName: overrides.fullName ?? 'Test Patient',
        email,
        phone: '+1-555-0199',
        medicalId: `MC-T${suffix}`,
      })
      .returning(),
  );
  const user = firstRow(
    await db
      .insert(users)
      .values({ email, passwordHash: testPasswordHash(), role: 'patient', patientId: patient.id })
      .returning(),
  );
  return { patient, user };
}

export async function createAdminUser(db: Db): Promise<UserRow> {
  return firstRow(
    await db
      .insert(users)
      .values({
        email: `admin-${uniqueSuffix()}@test.local`,
        passwordHash: testPasswordHash(),
        role: 'admin',
      })
      .returning(),
  );
}

/** A one-hour slot starting at the given ISO instant; `local_date` is its clinic date. */
export async function createSlot(
  db: Db,
  doctorId: string,
  startsAtIso: string,
  timeZone = 'America/New_York',
): Promise<SlotRow> {
  const startsAt = new Date(startsAtIso);
  if (Number.isNaN(startsAt.getTime())) throw new Error(`Invalid slot start: ${startsAtIso}`);
  return firstRow(
    await db
      .insert(slots)
      .values({
        doctorId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR_MS),
        localDate: toClinicDate(startsAt, timeZone),
      })
      .returning(),
  );
}

export async function insertAppointment(
  db: Db,
  appointment: {
    slotId: string;
    patientId: string;
    status?: 'confirmed' | 'cancelled';
    idempotencyKey?: string;
  },
): Promise<AppointmentRow> {
  const status = appointment.status ?? 'confirmed';
  const cancelled = status === 'cancelled';
  return firstRow(
    await db
      .insert(appointments)
      .values({
        slotId: appointment.slotId,
        patientId: appointment.patientId,
        status,
        idempotencyKey: appointment.idempotencyKey ?? null,
        cancelledAt: cancelled ? new Date() : null,
        cancellationReason: cancelled ? 'patient_cancelled' : null,
      })
      .returning(),
  );
}
