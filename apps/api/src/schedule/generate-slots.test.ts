import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { generateSlotsForWeek, type GeneratedSlot } from './generate-slots';

const TZ = 'America/New_York';
const WEEK = '2027-01-04'; // Monday
const hhmm = (d: Date) => DateTime.fromJSDate(d, { zone: TZ }).toFormat('HH:mm');
const morning = { id: 'd1', shift: 'morning', workingDays: [1, 2, 3, 4, 5, 6] } as const;
const afternoon = { id: 'd2', shift: 'afternoon', workingDays: [1, 2, 3, 4, 5, 6] } as const;
const on = (slots: GeneratedSlot[], date: string) => slots.filter((s) => s.localDate === date);

describe('generateSlotsForWeek', () => {
  it('B1: morning doctor gets 5 one-hour slots from 08:00 to 13:00 on a working day', () => {
    const day = on(generateSlotsForWeek(morning, WEEK, new Set(), TZ), '2027-01-04');
    expect(day.map((s) => hhmm(s.startsAt))).toEqual(['08:00', '09:00', '10:00', '11:00', '12:00']);
    expect(day.map((s) => hhmm(s.endsAt))).toEqual(['09:00', '10:00', '11:00', '12:00', '13:00']);
  });

  it('B2: afternoon doctor gets 6 one-hour slots from 13:00 to 19:00 on a working day', () => {
    const day = on(generateSlotsForWeek(afternoon, WEEK, new Set(), TZ), '2027-01-04');
    expect(day.map((s) => hhmm(s.startsAt))).toEqual([
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
    ]);
    expect(hhmm(day.at(-1)!.endsAt)).toBe('19:00');
  });

  it('B3: a week for a doctor working only some days has slots only on those days and none on Sunday', () => {
    const slots = generateSlotsForWeek({ ...morning, workingDays: [1, 3, 5] }, WEEK, new Set(), TZ);
    expect([...new Set(slots.map((s) => s.localDate))]).toEqual([
      '2027-01-04',
      '2027-01-06',
      '2027-01-08',
    ]);
    expect(slots).toHaveLength(15);
    expect(on(slots, '2027-01-10')).toHaveLength(0);
  });

  it('B4: a day off removes that date and leaves the other days unaffected', () => {
    const slots = generateSlotsForWeek(morning, WEEK, new Set(['2027-01-06']), TZ);
    expect(on(slots, '2027-01-06')).toHaveLength(0);
    for (const d of ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08', '2027-01-09']) {
      expect(on(slots, d)).toHaveLength(5);
    }
  });
});
