import { SHIFT_HOURS } from '@mc/shared';
import type { Shift } from '@mc/shared';

// ISO weekdays: 1 = Monday … 7 = Sunday.
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const SHIFT_NAMES: Record<Shift, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
};

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

/** "Mon, Wed, Fri" for ISO weekdays 1, 3 and 5. */
export function formatWorkingDays(workingDays: readonly number[]): string {
  return [...workingDays]
    .sort((first, second) => first - second)
    .map((weekday) => WEEKDAY_NAMES[weekday - 1])
    .join(', ');
}

/** "Morning" or "Afternoon". */
export function shiftName(shift: Shift): string {
  return SHIFT_NAMES[shift];
}

/** "08:00–13:00": the hours a shift covers, in clinic time. */
export function formatShiftHours(shift: Shift): string {
  const { start, end } = SHIFT_HOURS[shift];

  return `${hourLabel(start)}–${hourLabel(end)}`;
}
