import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Constraint names are part of the contract: services map a violation of a named constraint
 * to a specific domain error (e.g. a race on the same slot becomes SLOT_TAKEN).
 */
export const CONSTRAINTS = {
  oneConfirmedPerSlot: 'appointments_one_confirmed_per_slot',
  patientIdempotencyKey: 'appointments_patient_idempotency_key',
  slotDoctorStart: 'slots_doctor_starts_key',
  usersRolePatient: 'users_role_patient_ck',
  doctorsWorkingDays: 'doctors_working_days_ck',
  appointmentsCancelConsistency: 'appointments_cancel_consistency_ck',
  slotsTimeOrder: 'slots_time_order_ck',
} as const;

export const roleEnum = pgEnum('user_role', ['patient', 'admin']);
export const shiftEnum = pgEnum('shift', ['morning', 'afternoon']);
export const appointmentStatusEnum = pgEnum('appointment_status', ['confirmed', 'cancelled']);
export const cancellationReasonEnum = pgEnum('cancellation_reason', [
  'patient_cancelled',
  'doctor_day_off',
]);

export const patients = pgTable('patients', {
  id: uuid('id').primaryKey().defaultRandom(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  medicalId: text('medical_id').notNull().unique(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: roleEnum('role').notNull(),
    patientId: uuid('patient_id').references(() => patients.id),
  },
  (t) => [
    // A patient account always points at a patient record; an admin never does.
    check(
      CONSTRAINTS.usersRolePatient,
      sql`(${t.role} = 'patient') = (${t.patientId} IS NOT NULL)`,
    ),
  ],
);

export const doctors = pgTable(
  'doctors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    externalRef: text('external_ref').notNull().unique(),
    fullName: text('full_name').notNull(),
    specialty: text('specialty').notNull(),
    shift: shiftEnum('shift').notNull(),
    workingDays: smallint('working_days').array().notNull(),
  },
  (t) => [
    // ISO weekdays Mon(1)–Sat(6) only: Sunday is impossible at the database level.
    check(
      CONSTRAINTS.doctorsWorkingDays,
      sql`${t.workingDays} <@ ARRAY[1,2,3,4,5,6]::smallint[] AND cardinality(${t.workingDays}) > 0`,
    ),
  ],
);

export const slots = pgTable(
  'slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    doctorId: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
  },
  (t) => [
    // Makes slot generation idempotent: INSERT ... ON CONFLICT (doctor_id, starts_at) DO NOTHING.
    unique(CONSTRAINTS.slotDoctorStart).on(t.doctorId, t.startsAt),
    index('slots_local_date_doctor_idx').on(t.localDate, t.doctorId),
    check(CONSTRAINTS.slotsTimeOrder, sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const doctorDaysOff = pgTable(
  'doctor_days_off',
  {
    doctorId: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id),
    date: date('date', { mode: 'string' }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.doctorId, t.date] })],
);

export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slotId: uuid('slot_id')
      .notNull()
      .references(() => slots.id),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id),
    status: appointmentStatusEnum('status').notNull(),
    idempotencyKey: uuid('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: uuid('cancelled_by').references(() => users.id),
    cancellationReason: cancellationReasonEnum('cancellation_reason'),
  },
  (t) => [
    // The double-booking guarantee: at most one confirmed appointment per slot. Cancelled rows
    // are kept as history and do not block the slot.
    uniqueIndex(CONSTRAINTS.oneConfirmedPerSlot)
      .on(t.slotId)
      .where(sql`status = 'confirmed'`),
    // Retry safety: the same patient resending the same key is recognised as the same booking.
    unique(CONSTRAINTS.patientIdempotencyKey).on(t.patientId, t.idempotencyKey),
    index('appointments_patient_idx').on(t.patientId),
    check(
      CONSTRAINTS.appointmentsCancelConsistency,
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)`,
    ),
  ],
);

export type PatientRow = typeof patients.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type DoctorRow = typeof doctors.$inferSelect;
export type SlotRow = typeof slots.$inferSelect;
export type AppointmentRow = typeof appointments.$inferSelect;
