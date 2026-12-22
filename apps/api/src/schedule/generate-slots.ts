import { addDays, clinicInstant, isoWeekday } from './clinic-time';

export type Shift = 'morning' | 'afternoon';

/** Shift boundaries in clinic-local hours; each hour in [start, end) is one 1-hour slot. */
export const SHIFT_HOURS: Record<Shift, { start: number; end: number }> = {
  morning: { start: 8, end: 13 },
  afternoon: { start: 13, end: 19 },
};

export interface DoctorSchedule {
  id: string;
  shift: Shift;
  /** ISO weekdays (1 = Monday … 6 = Saturday). */
  workingDays: readonly number[];
}

export interface GeneratedSlot {
  doctorId: string;
  localDate: string;
  startsAt: Date;
  endsAt: Date;
}

/**
 * Pure slot generation for one doctor and one clinic week (Monday–Saturday).
 * Sunday never produces slots; dates in `daysOff` are skipped.
 */
export function generateSlotsForWeek(
  doctor: DoctorSchedule,
  weekStart: string,
  daysOff: ReadonlySet<string>,
  timeZone: string,
): GeneratedSlot[] {
  if (isoWeekday(weekStart) !== 1) throw new Error('weekStart must be a Monday');

  const { start, end } = SHIFT_HOURS[doctor.shift];
  const slots: GeneratedSlot[] = [];

  for (let offset = 0; offset < 6; offset++) {
    const localDate = addDays(weekStart, offset);
    if (!doctor.workingDays.includes(isoWeekday(localDate)) || daysOff.has(localDate)) continue;

    for (let hour = start; hour < end; hour++) {
      slots.push({
        doctorId: doctor.id,
        localDate,
        startsAt: clinicInstant(localDate, hour, timeZone),
        endsAt: clinicInstant(localDate, hour + 1, timeZone),
      });
    }
  }
  return slots;
}
