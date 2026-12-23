import type { Shift } from './contract';

/**
 * Shift boundaries in clinic-local hours; each hour in [start, end) is one 1-hour slot.
 * The API generates slots from these and the admin screens show them as opening hours.
 */
export const SHIFT_HOURS: Record<Shift, { start: number; end: number }> = {
  morning: { start: 8, end: 13 },
  afternoon: { start: 13, end: 19 },
};
