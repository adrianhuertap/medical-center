import type { AdminAppointmentDto, AppointmentDto, SlotDto } from '@mc/shared';
import type { AppointmentRow, DoctorRow, PatientRow, SlotRow } from '../db/schema';

/** Database rows → API shape. Instants leave the API as ISO-8601 UTC strings. */
export function toSlotDto({ slot, doctor }: { slot: SlotRow; doctor: DoctorRow }): SlotDto {
  return {
    id: slot.id,
    doctor: { id: doctor.id, fullName: doctor.fullName, specialty: doctor.specialty },
    startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(),
    localDate: slot.localDate,
  };
}

export function toAppointmentDto({
  appointment,
  slot,
  doctor,
}: {
  appointment: AppointmentRow;
  slot: SlotRow;
  doctor: DoctorRow;
}): AppointmentDto {
  return {
    id: appointment.id,
    status: appointment.status,
    slot: toSlotDto({ slot, doctor }),
    createdAt: appointment.createdAt.toISOString(),
    cancelledAt: appointment.cancelledAt?.toISOString() ?? null,
    cancellationReason: appointment.cancellationReason,
  };
}

/** The admin view adds the patient's contact details so the clinic can reach them. */
export function toAdminAppointmentDto({
  patient,
  ...appointmentRows
}: {
  appointment: AppointmentRow;
  slot: SlotRow;
  doctor: DoctorRow;
  patient: PatientRow;
}): AdminAppointmentDto {
  return {
    ...toAppointmentDto(appointmentRows),
    patient: {
      id: patient.id,
      fullName: patient.fullName,
      email: patient.email,
      phone: patient.phone,
      medicalId: patient.medicalId,
    },
  };
}
