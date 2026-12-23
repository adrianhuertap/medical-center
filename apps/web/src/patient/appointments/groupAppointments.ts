import type { AppointmentDto } from '@mc/shared';

export interface GroupedAppointments {
  /** Confirmed and not started yet, soonest first. */
  upcoming: AppointmentDto[];
  /** Confirmed and already started, most recent first. */
  past: AppointmentDto[];
  /** Cancelled, whenever they were for. */
  cancelled: AppointmentDto[];
}

function startTime(appointment: AppointmentDto): number {
  return Date.parse(appointment.slot.startsAt);
}

/** Splits a patient's appointments into the three lists on "My appointments". */
export function groupAppointments(appointments: AppointmentDto[], now: Date): GroupedAppointments {
  const nowTime = now.getTime();
  const confirmed = appointments.filter((appointment) => appointment.status === 'confirmed');

  const upcoming = confirmed
    .filter((appointment) => startTime(appointment) > nowTime)
    .sort((first, second) => startTime(first) - startTime(second));

  const past = confirmed
    .filter((appointment) => startTime(appointment) <= nowTime)
    .sort((first, second) => startTime(second) - startTime(first));

  const cancelled = appointments.filter((appointment) => appointment.status === 'cancelled');

  return { upcoming, past, cancelled };
}
