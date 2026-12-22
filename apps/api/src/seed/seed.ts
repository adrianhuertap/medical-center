import bcrypt from 'bcryptjs';
import { and, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { appointments, doctors, patients, slots, users, type SlotRow } from '../db/schema';
import { addDays, clinicInstant, startOfClinicWeek } from '../schedule/clinic-time';
import { ensureSlotWindow } from '../schedule/slot-window';
import { deriveDoctorSeeds, deriveSeedBookings, loadSeedFile } from './derive';

/** Password of every demo account (documented in the README; demo data only). */
export const DEMO_PASSWORD = 'Clinic2026!';

const DEMO_PATIENTS = ['One', 'Two', 'Three', 'Four'].map((word, i) => ({
  fullName: `Patient ${word}`,
  email: `patient${i + 1}@clinic.test`,
  phone: `+1-555-010${i + 1}`,
  medicalId: `MC-000${i + 1}`,
}));

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Arbitrary constant key so concurrent seeders (e.g. two instances starting) take turns. */
const SEED_LOCK_KEY = 4_204_201;

export async function truncateAllTables(db: Db): Promise<void> {
  await db.execute(
    sql`TRUNCATE appointments, doctor_days_off, slots, doctors, users, patients RESTART IDENTITY CASCADE`,
  );
}

/**
 * Inserts the demo data in one transaction: 4 patients with accounts, 1 admin, the 8 doctors
 * from the seed file, the rolling slot window, the file's 22 bookings moved to next week, and
 * per patient one past appointment and one cancelled appointment in the previous week, so
 * every list in the patient view has data.
 */
export async function seedDatabase(db: Db, opts: { now: Date; tz: string }): Promise<void> {
  const { now, tz } = opts;
  const file = loadSeedFile();
  const doctorSeeds = deriveDoctorSeeds(file);
  const bookings = deriveSeedBookings(file);
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await db.transaction(async (tx) => {
    const patientRows = (await tx.insert(patients).values(DEMO_PATIENTS).returning()).sort((a, b) =>
      a.medicalId.localeCompare(b.medicalId),
    );
    const patientUsers = await tx
      .insert(users)
      .values(
        patientRows.map((p) => ({
          email: p.email,
          passwordHash,
          role: 'patient' as const,
          patientId: p.id,
        })),
      )
      .returning();
    await tx.insert(users).values({ email: 'admin@clinic.test', passwordHash, role: 'admin' });
    const userIdByPatient = new Map(patientUsers.map((u) => [u.patientId, u.id]));

    const doctorRows = (await tx.insert(doctors).values(doctorSeeds).returning()).sort((a, b) =>
      a.externalRef.localeCompare(b.externalRef),
    );
    const doctorIdByRef = new Map(doctorRows.map((d) => [d.externalRef, d.id]));

    await ensureSlotWindow(tx, now, tz);

    const thisWeek = startOfClinicWeek(now, tz);
    const previousWeek = addDays(thisWeek, -7);
    const nextWeek = addDays(thisWeek, 7);
    const slotRows = await tx
      .select()
      .from(slots)
      .where(and(gte(slots.localDate, previousWeek), lte(slots.localDate, addDays(nextWeek, 6))));
    const slotByKey = new Map(slotRows.map((s) => [`${s.doctorId}|${s.startsAt.getTime()}`, s]));

    // The file's booked entries: same doctor, weekday and hour, next week; patients round-robin.
    const upcoming = bookings.map((booking, i) => {
      const doctorId = doctorIdByRef.get(booking.externalRef);
      const date = addDays(nextWeek, booking.isoWeekday - 1);
      const startsAt = clinicInstant(date, booking.hour, tz);
      const slot = doctorId && slotByKey.get(`${doctorId}|${startsAt.getTime()}`);
      const patient = patientRows[i % patientRows.length];
      if (!slot || !patient) {
        throw new Error(
          `No slot for seed booking ${booking.externalRef} on ${date} at ${booking.hour}:00`,
        );
      }
      return {
        slotId: slot.id,
        patientId: patient.id,
        status: 'confirmed' as const,
        createdAt: now,
      };
    });

    // Patient i: doctor i's first slot last week (attended) and second slot (cancelled).
    const history = patientRows.flatMap((patient, i) => {
      const doctor = doctorRows[i];
      const lastWeekSlots = slotRows
        .filter((s) => doctor && s.doctorId === doctor.id && s.localDate < thisWeek)
        .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      const [attended, cancelled] = lastWeekSlots;
      if (!attended || !cancelled) {
        throw new Error(
          `Doctor ${doctor?.externalRef} has fewer than 2 slots in week ${previousWeek}`,
        );
      }
      const bookedAt = (slot: SlotRow) => new Date(slot.startsAt.getTime() - 3 * DAY_MS);
      return [
        {
          slotId: attended.id,
          patientId: patient.id,
          status: 'confirmed' as const,
          createdAt: bookedAt(attended),
        },
        {
          slotId: cancelled.id,
          patientId: patient.id,
          status: 'cancelled' as const,
          createdAt: bookedAt(cancelled),
          cancelledAt: new Date(cancelled.startsAt.getTime() - DAY_MS),
          cancelledBy: userIdByPatient.get(patient.id) ?? null,
          cancellationReason: 'patient_cancelled' as const,
        },
      ];
    });

    await tx.insert(appointments).values([...upcoming, ...history]);
  });
}

/**
 * Seeds only an empty database (no users yet). Returns true when it seeded. Holds an advisory
 * lock for the check-then-insert, so two processes starting together cannot both seed.
 */
export async function seedIfEmpty(db: Db, opts: { now: Date; tz: string }): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY})`);
    if ((await tx.$count(users)) > 0) return false;
    await seedDatabase(tx, opts);
    return true;
  });
}
