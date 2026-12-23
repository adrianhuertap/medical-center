import type { DoctorDto } from '@mc/shared';
import type { DoctorRow } from '../db/schema';

export function toDoctorDto(doctor: DoctorRow): DoctorDto {
  return {
    id: doctor.id,
    externalRef: doctor.externalRef,
    fullName: doctor.fullName,
    specialty: doctor.specialty,
    shift: doctor.shift,
    workingDays: doctor.workingDays,
  };
}
