import type { AppointmentDto } from '@mc/shared';
import { useId } from 'react';
import { Link } from 'react-router';
import { loadErrorMessage } from '../../api/error-messages';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Spinner } from '../../components/Spinner';
import { formatDateHeading, formatTime } from '../../lib/format';
import { useMyAppointments } from './queries';
import styles from './MyAppointmentsPage.module.css';

function isUpcoming(appointment: AppointmentDto, now: number): boolean {
  return appointment.status === 'confirmed' && Date.parse(appointment.slot.startsAt) > now;
}

function UpcomingList({
  appointments,
  clinicTimeZone,
}: {
  appointments: AppointmentDto[];
  clinicTimeZone: string;
}) {
  if (appointments.length === 0) {
    return (
      <EmptyState title="You have no upcoming appointments.">
        <Link to="/slots">Find an open slot</Link> to book one.
      </EmptyState>
    );
  }

  return (
    <ul className={styles.list}>
      {appointments.map(({ id, slot }) => (
        <li key={id} className={styles.item}>
          <span className={styles.time}>
            <span className={styles.startTime}>{formatTime(slot.startsAt, clinicTimeZone)}</span>
            <span className={styles.endTime}>until {formatTime(slot.endsAt, clinicTimeZone)}</span>
          </span>
          <span className={styles.details}>
            <span className={styles.doctor}>
              {slot.doctor.fullName}, {slot.doctor.specialty}
            </span>
            <span className={styles.date}>{formatDateHeading(slot.localDate)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function MyAppointmentsPage() {
  const appointmentsQuery = useMyAppointments();
  const upcomingHeadingId = useId();

  if (appointmentsQuery.isPending) {
    return (
      <>
        <h1>My appointments</h1>
        <Spinner label="Loading your appointments…" />
      </>
    );
  }

  if (!appointmentsQuery.data) {
    return (
      <>
        <h1>My appointments</h1>
        <ErrorState
          title="Your appointments couldn't be loaded."
          message={loadErrorMessage(appointmentsQuery.error)}
          onRetry={() => void appointmentsQuery.refetch()}
        />
      </>
    );
  }

  const { appointments, clinicTimeZone } = appointmentsQuery.data;
  // "Now" is when the list was last fetched, which keeps rendering pure; the list is fetched
  // again whenever the page is revisited or the window regains focus.
  const now = appointmentsQuery.dataUpdatedAt;

  return (
    <>
      <h1>My appointments</h1>

      <section aria-labelledby={upcomingHeadingId}>
        <h2 id={upcomingHeadingId}>Upcoming</h2>
        <UpcomingList
          appointments={appointments.filter((appointment) => isUpcoming(appointment, now))}
          clinicTimeZone={clinicTimeZone}
        />
      </section>
    </>
  );
}
