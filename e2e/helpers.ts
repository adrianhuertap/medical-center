import type { SlotDto } from '@mc/shared';
import type { Page } from '@playwright/test';
import { DateTime } from 'luxon';

// The E2E run gets its own API port, web port and database, so it never touches the
// development servers (3000 / 5173) or the development data.
export const E2E_API_URL = 'http://localhost:3001';
export const E2E_WEB_URL = 'http://localhost:5174';
export const E2E_DATABASE_URL = 'postgres://mc:mc@localhost:5433/medical_center_e2e';

// Every seeded account (admin@clinic.test, patient1…4@clinic.test) uses this password.
export const DEMO_PASSWORD = 'Clinic2026!';

/**
 * A clinic-local date (YYYY-MM-DD) on the given ISO weekday (1 = Monday … 6 = Saturday),
 * `weeksAhead` weeks from the current week. The default, the week after next, has open slots
 * but none of the seeded bookings (those are all next week).
 */
export function futureDate(isoWeekday: number, weeksAhead = 2, timeZone = 'America/New_York') {
  const startOfThisWeek = DateTime.now().setZone(timeZone).startOf('week');

  return startOfThisWeek.plus({ weeks: weeksAhead, days: isoWeekday - 1 }).toISODate()!;
}

/** On the slots page: show one specialty's open slots on one date. */
export async function filterSlots(page: Page, specialty: string, date: string) {
  await page.getByLabel('Specialty').selectOption(specialty);
  await page.getByLabel('Date').fill(date);
}

/** How the app writes a slot's day and start time: "Monday, January 4, 2027" and "08:00". */
export function slotLabels(slot: SlotDto, timeZone = 'America/New_York') {
  return {
    date: DateTime.fromISO(slot.localDate, { locale: 'en-US' }).toFormat('cccc, LLLL d, yyyy'),
    time: DateTime.fromISO(slot.startsAt).setZone(timeZone).toFormat('HH:mm'),
  };
}
