import { readFileSync } from 'node:fs';
import path from 'node:path';
import { packageRoot } from '../package-root';
import { isoWeekday } from '../schedule/clinic-time';
import { SHIFT_HOURS, type Shift } from '../schedule/generate-slots';

/**
 * Shape of seed/medical-center-slots.json (the file provided with the brief, kept unchanged).
 * Only `doctors` is inserted; `slots` is used to derive each doctor's working days and the
 * demo bookings. See the design notes: the file's own week is in the past.
 */
export interface SeedFile {
  doctors: { id: string; name: string; specialty: string; shift: Shift }[];
  slots: {
    id: string;
    doctorId: string;
    date: string;
    startTime: string;
    shift: Shift;
    status: 'available' | 'booked';
  }[];
}

export interface DoctorSeed {
  externalRef: string;
  fullName: string;
  specialty: string;
  shift: Shift;
  workingDays: number[];
}

/** A booked entry from the file: same doctor, weekday and hour, re-dated to next week. */
export interface SeedBooking {
  externalRef: string;
  isoWeekday: number;
  hour: number;
}

export function loadSeedFile(): SeedFile {
  const file = path.join(packageRoot(), 'seed', 'medical-center-slots.json');
  return JSON.parse(readFileSync(file, 'utf8')) as SeedFile;
}

/**
 * One DoctorSeed per doctor, in file order. Working days are the distinct ISO weekdays the
 * doctor's slots fall on. Fails loudly (naming the doctor) if the file contradicts the shift
 * rules, so a bad seed file never produces a doctor with the wrong schedule.
 */
export function deriveDoctorSeeds(file: SeedFile): DoctorSeed[] {
  return file.doctors.map((doctor) => {
    const doctorLabel = `${doctor.id} (${doctor.name})`;
    const shiftHours = SHIFT_HOURS[doctor.shift];
    if (!shiftHours)
      throw new Error(`Seed doctor ${doctorLabel} has an unknown shift: ${doctor.shift}`);
    const slotsPerDay = shiftHours.end - shiftHours.start;

    const slotCountByDate = new Map<string, number>();
    for (const slot of file.slots) {
      if (slot.doctorId !== doctor.id) continue;
      if (slot.shift !== doctor.shift) {
        throw new Error(
          `Seed doctor ${doctorLabel}: slot ${slot.id} is ${slot.shift} but the doctor works ${doctor.shift}`,
        );
      }
      slotCountByDate.set(slot.date, (slotCountByDate.get(slot.date) ?? 0) + 1);
    }
    if (slotCountByDate.size === 0) {
      throw new Error(`Seed doctor ${doctorLabel} has no slots, so working days cannot be derived`);
    }
    for (const [date, count] of slotCountByDate) {
      if (count !== slotsPerDay) {
        throw new Error(
          `Seed doctor ${doctorLabel}: ${date} has ${count} slots, expected ${slotsPerDay} for a ${doctor.shift} shift`,
        );
      }
    }

    const workingDays = [...new Set([...slotCountByDate.keys()].map(isoWeekday))].sort(
      (left, right) => left - right,
    );
    return {
      externalRef: doctor.id,
      fullName: doctor.name,
      specialty: doctor.specialty,
      shift: doctor.shift,
      workingDays,
    };
  });
}

/** The file's booked entries, in file order. */
export function deriveSeedBookings(file: SeedFile): SeedBooking[] {
  return file.slots
    .filter((slot) => slot.status === 'booked')
    .map((slot) => ({
      externalRef: slot.doctorId,
      isoWeekday: isoWeekday(slot.date),
      hour: Number(slot.startTime.slice(0, 2)),
    }));
}
