import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { generateSlotsForWeek, type GeneratedSlot } from './generate-slots';

const CLINIC_TIME_ZONE = 'America/New_York';
const WEEK_START = '2027-01-04'; // a Monday
const NO_DAYS_OFF = new Set<string>();

const morningDoctor = {
  id: 'morning-doctor',
  shift: 'morning',
  workingDays: [1, 2, 3, 4, 5, 6],
} as const;
const afternoonDoctor = {
  id: 'afternoon-doctor',
  shift: 'afternoon',
  workingDays: [1, 2, 3, 4, 5, 6],
} as const;

/** Wall-clock time at the clinic, e.g. "08:00". */
function clinicClockTime(instant: Date): string {
  return DateTime.fromJSDate(instant, { zone: CLINIC_TIME_ZONE }).toFormat('HH:mm');
}

function slotsOnDate(generatedSlots: GeneratedSlot[], localDate: string): GeneratedSlot[] {
  return generatedSlots.filter((slot) => slot.localDate === localDate);
}

describe('generateSlotsForWeek', () => {
  it('B1: morning doctor gets 5 one-hour slots from 08:00 to 13:00 on a working day', () => {
    const weekSlots = generateSlotsForWeek(
      morningDoctor,
      WEEK_START,
      NO_DAYS_OFF,
      CLINIC_TIME_ZONE,
    );
    const mondaySlots = slotsOnDate(weekSlots, '2027-01-04');

    expect(mondaySlots.map((slot) => clinicClockTime(slot.startsAt))).toEqual([
      '08:00',
      '09:00',
      '10:00',
      '11:00',
      '12:00',
    ]);
    expect(mondaySlots.map((slot) => clinicClockTime(slot.endsAt))).toEqual([
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
    ]);
  });

  it('B2: afternoon doctor gets 6 one-hour slots from 13:00 to 19:00 on a working day', () => {
    const weekSlots = generateSlotsForWeek(
      afternoonDoctor,
      WEEK_START,
      NO_DAYS_OFF,
      CLINIC_TIME_ZONE,
    );
    const mondaySlots = slotsOnDate(weekSlots, '2027-01-04');

    expect(mondaySlots.map((slot) => clinicClockTime(slot.startsAt))).toEqual([
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
    ]);
    expect(clinicClockTime(mondaySlots.at(-1)!.endsAt)).toBe('19:00');
  });

  it('B3: a week for a doctor working only some days has slots only on those days and none on Sunday', () => {
    const mondayWednesdayFridayDoctor = { ...morningDoctor, workingDays: [1, 3, 5] };

    const weekSlots = generateSlotsForWeek(
      mondayWednesdayFridayDoctor,
      WEEK_START,
      NO_DAYS_OFF,
      CLINIC_TIME_ZONE,
    );

    const datesWithSlots = [...new Set(weekSlots.map((slot) => slot.localDate))];
    expect(datesWithSlots).toEqual(['2027-01-04', '2027-01-06', '2027-01-08']);
    expect(weekSlots).toHaveLength(15);
    expect(slotsOnDate(weekSlots, '2027-01-10')).toHaveLength(0); // Sunday
  });

  it('B4: a day off removes that date and leaves the other days unaffected', () => {
    const wednesdayOff = new Set(['2027-01-06']);

    const weekSlots = generateSlotsForWeek(
      morningDoctor,
      WEEK_START,
      wednesdayOff,
      CLINIC_TIME_ZONE,
    );

    expect(slotsOnDate(weekSlots, '2027-01-06')).toHaveLength(0);
    const otherWorkingDays = ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08', '2027-01-09'];
    for (const workingDay of otherWorkingDays) {
      expect(slotsOnDate(weekSlots, workingDay)).toHaveLength(5);
    }
  });
});
