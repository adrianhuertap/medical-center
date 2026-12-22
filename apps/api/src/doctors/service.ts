import type { DoctorDto } from '@mc/shared';
import { asc } from 'drizzle-orm';
import type { Db } from '../db/client';
import { doctors } from '../db/schema';
import { toDoctorDto } from './dto';

/** All doctors by name, plus the distinct specialties (sorted) for the filter dropdown. */
export async function listDoctors(
  db: Db,
): Promise<{ doctors: DoctorDto[]; specialties: string[] }> {
  const doctorRows = await db.select().from(doctors).orderBy(asc(doctors.fullName));

  const specialties = [...new Set(doctorRows.map((doctor) => doctor.specialty))].sort();

  return { doctors: doctorRows.map(toDoctorDto), specialties };
}
