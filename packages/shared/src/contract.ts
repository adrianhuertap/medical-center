/**
 * The API contract shared by the API (request validation, response serialization, OpenAPI)
 * and the web app (typed client). Each schema has a TypeScript type of the same name.
 * Instants are ISO-8601 UTC strings; calendar dates are clinic-local YYYY-MM-DD strings.
 *
 * DTO = Data Transfer Object: the JSON shape the API sends and receives. It is deliberately
 * separate from the database row types (`SlotRow`, `AppointmentRow`, … in apps/api), so the
 * database can change without breaking the web app and internal columns never leak out.
 */
import { z } from 'zod';
import { IsoDate, isoWeekdayOf } from './dates';
import { ERROR_CODES } from './errors';

const Id = z.uuid();
const Instant = z.iso.datetime();

// --- Enums -------------------------------------------------------------------------------

export const Role = z.enum(['patient', 'admin']);
export type Role = z.infer<typeof Role>;

export const Shift = z.enum(['morning', 'afternoon']);
export type Shift = z.infer<typeof Shift>;

export const AppointmentStatus = z.enum(['confirmed', 'cancelled']);
export type AppointmentStatus = z.infer<typeof AppointmentStatus>;

export const CancellationReason = z.enum(['patient_cancelled', 'doctor_day_off']);
export type CancellationReason = z.infer<typeof CancellationReason>;

// --- Auth --------------------------------------------------------------------------------

export const UserDto = z.object({
  id: Id,
  email: z.string(),
  role: Role,
  displayName: z.string(),
  patientId: Id.nullable(),
});
export type UserDto = z.infer<typeof UserDto>;

export const LoginRequest = z.object({
  email: z.string().trim().min(1, 'Enter your email'),
  password: z.string().min(1, 'Enter your password'),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({ token: z.string(), user: UserDto });
export type LoginResponse = z.infer<typeof LoginResponse>;

// --- Doctors and slots -------------------------------------------------------------------

export const DoctorDto = z.object({
  id: Id,
  externalRef: z.string(),
  fullName: z.string(),
  specialty: z.string(),
  shift: Shift,
  workingDays: z.array(z.number().int().min(1).max(6)),
});
export type DoctorDto = z.infer<typeof DoctorDto>;

export const DoctorsResponse = z.object({
  clinicTimeZone: z.string(),
  doctors: z.array(DoctorDto),
  specialties: z.array(z.string()),
});
export type DoctorsResponse = z.infer<typeof DoctorsResponse>;

export const SlotDto = z.object({
  id: Id,
  doctor: z.object({ id: Id, fullName: z.string(), specialty: z.string() }),
  startsAt: Instant,
  endsAt: Instant,
  localDate: IsoDate,
});
export type SlotDto = z.infer<typeof SlotDto>;

export const AvailableSlotsQuery = z.object({
  specialty: z.string().min(1).optional(),
  doctorId: Id.optional(),
  date: IsoDate.optional(),
});
export type AvailableSlotsQuery = z.infer<typeof AvailableSlotsQuery>;

export const AvailableSlotsResponse = z.object({
  clinicTimeZone: z.string(),
  slots: z.array(SlotDto),
});
export type AvailableSlotsResponse = z.infer<typeof AvailableSlotsResponse>;

// --- Appointments ------------------------------------------------------------------------

export const BookRequest = z.object({ slotId: Id });
export type BookRequest = z.infer<typeof BookRequest>;

/** The browser creates one key per booking attempt and resends it on every retry. */
// Loose: a request always carries other headers (Authorization, Content-Type, …) to keep.
export const IdempotencyHeaders = z.looseObject({ 'idempotency-key': Id });
export type IdempotencyHeaders = z.infer<typeof IdempotencyHeaders>;

export const AppointmentDto = z.object({
  id: Id,
  status: AppointmentStatus,
  slot: SlotDto,
  createdAt: Instant,
  cancelledAt: Instant.nullable(),
  cancellationReason: CancellationReason.nullable(),
});
export type AppointmentDto = z.infer<typeof AppointmentDto>;

export const MyAppointmentsResponse = z.object({
  clinicTimeZone: z.string(),
  appointments: z.array(AppointmentDto),
});
export type MyAppointmentsResponse = z.infer<typeof MyAppointmentsResponse>;

export const AdminAppointmentDto = AppointmentDto.extend({
  patient: z.object({
    id: Id,
    fullName: z.string(),
    email: z.string(),
    phone: z.string(),
    medicalId: z.string(),
  }),
});
export type AdminAppointmentDto = z.infer<typeof AdminAppointmentDto>;

export const AdminAppointmentsQuery = z.object({
  date: IsoDate.optional(),
  doctorId: Id.optional(),
  status: AppointmentStatus.optional(),
});
export type AdminAppointmentsQuery = z.infer<typeof AdminAppointmentsQuery>;

export const AdminAppointmentsResponse = z.object({
  clinicTimeZone: z.string(),
  appointments: z.array(AdminAppointmentDto),
});
export type AdminAppointmentsResponse = z.infer<typeof AdminAppointmentsResponse>;

// --- Day off (cancel the affected appointments and report them) ----------------

export const AffectedAppointmentDto = z.object({
  appointmentId: Id,
  startsAt: Instant,
  patient: z.object({ fullName: z.string(), email: z.string(), phone: z.string() }),
});
export type AffectedAppointmentDto = z.infer<typeof AffectedAppointmentDto>;

export const DayOffPreviewQuery = z.object({ date: IsoDate });
export type DayOffPreviewQuery = z.infer<typeof DayOffPreviewQuery>;

export const DayOffPreviewResponse = z.object({
  doctor: DoctorDto,
  date: IsoDate,
  alreadyOff: z.boolean(),
  affected: z.array(AffectedAppointmentDto),
});
export type DayOffPreviewResponse = z.infer<typeof DayOffPreviewResponse>;

export const MarkDayOffRequest = z.object({
  date: IsoDate,
  /** The appointments the admin saw in the preview; anything booked since makes it stale. */
  expectedAppointmentIds: z.array(Id),
});
export type MarkDayOffRequest = z.infer<typeof MarkDayOffRequest>;

export const MarkDayOffResponse = z.object({
  dayOff: z.object({ doctorId: Id, date: IsoDate }),
  cancelled: z.array(AffectedAppointmentDto),
});
export type MarkDayOffResponse = z.infer<typeof MarkDayOffResponse>;

// --- Slot generation ---------------------------------------------------------------------

export const GenerateWeekRequest = z.object({
  weekStart: IsoDate.refine((date) => isoWeekdayOf(date) === 1, 'weekStart must be a Monday'),
});
export type GenerateWeekRequest = z.infer<typeof GenerateWeekRequest>;

export const GenerateWeekResponse = z.object({ weekStart: IsoDate, created: z.number().int() });
export type GenerateWeekResponse = z.infer<typeof GenerateWeekResponse>;

// --- Errors (RFC 9457 problem details) ---------------------------------------------------

export const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.enum(ERROR_CODES),
  detail: z.string().optional(),
  requestId: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  affected: z.array(AffectedAppointmentDto).optional(),
});
export type Problem = z.infer<typeof Problem>;
