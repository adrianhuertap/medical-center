import { DateTime } from 'luxon';

/**
 * Calendar helpers for the clinic's local time.
 *
 * Local dates are plain `YYYY-MM-DD` strings (no time zone). Instants are `Date`s (UTC).
 * Converting between them always goes through the clinic's IANA time zone, so a
 * daylight-saving change moves the UTC instant, never the local wall-clock time.
 */

function parseLocalDate(localDate: string): DateTime {
  const dateTime = DateTime.fromISO(localDate, { zone: 'UTC' });
  if (!dateTime.isValid) throw new Error(`Invalid local date: ${localDate}`);
  return dateTime;
}

/** ISO weekday of a local date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(localDate: string): number {
  return parseLocalDate(localDate).weekday;
}

export function addDays(localDate: string, days: number): string {
  return parseLocalDate(localDate).plus({ days }).toISODate()!;
}

/** The clinic calendar date on which `instant` falls. */
export function toClinicDate(instant: Date, timeZone: string): string {
  return DateTime.fromJSDate(instant, { zone: timeZone }).toISODate()!;
}

/** Monday (as a local date) of the clinic week containing `instant`. Sunday belongs to the week that began the previous Monday. */
export function startOfClinicWeek(instant: Date, timeZone: string): string {
  return DateTime.fromJSDate(instant, { zone: timeZone }).startOf('week').toISODate()!;
}

/** The instant at which the clinic's wall clock reads `hour:00` on `localDate`. */
export function clinicInstant(localDate: string, hour: number, timeZone: string): Date {
  const dateTime = DateTime.fromISO(localDate, { zone: timeZone }).set({
    hour,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
  if (!dateTime.isValid)
    throw new Error(`Invalid clinic time: ${localDate} ${hour}:00 ${timeZone}`);
  return dateTime.toJSDate();
}
