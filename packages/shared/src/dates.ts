import { z } from 'zod';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * True for a calendar date written as YYYY-MM-DD that actually exists: `2027-02-30` and
 * `2027-13-01` are rejected, because JavaScript would silently roll them over to another day.
 */
export function isRealIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** A clinic calendar date (no time, no zone), e.g. `2027-01-04`. */
export const IsoDate = z.string().refine(isRealIsoDate, 'Expected a real date as YYYY-MM-DD');

/** ISO weekday of a real YYYY-MM-DD date: 1 = Monday … 7 = Sunday. */
export function isoWeekdayOf(isoDate: string): number {
  const weekday = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}
