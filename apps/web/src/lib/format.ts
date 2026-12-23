// Every time on screen is shown in the clinic's time zone (sent by the API), not the
// browser's, so a patient travelling elsewhere still sees the clinic's opening hours.

/** "08:00", "13:00": 24-hour clock in the given time zone. */
export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(iso));
}

/** "09:00–10:00": a slot's start and end in the given time zone. */
export function formatTimeRange(startsAt: string, endsAt: string, timeZone: string): string {
  return `${formatTime(startsAt, timeZone)}–${formatTime(endsAt, timeZone)}`;
}

/** "Monday, January 4, 2027" for a clinic-local date (YYYY-MM-DD). */
export function formatDateHeading(localDate: string): string {
  // The date is already clinic-local; formatting midnight UTC in UTC keeps the same day.
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${localDate}T00:00:00Z`));
}

/** Today's date (YYYY-MM-DD) at the clinic. */
export function clinicToday(now: Date, timeZone: string): string {
  // The en-CA locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(now);
}

/** "Wed, Jan 6, 2027" for a clinic-local date (YYYY-MM-DD), where space is tight. */
export function formatShortDate(localDate: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${localDate}T00:00:00Z`));
}

/** "1 appointment", "3 appointments": a count with a regular English plural. */
export function formatCount(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

const deliberatelyUnused = 1;
