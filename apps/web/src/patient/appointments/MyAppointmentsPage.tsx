import type { AppointmentDto, CancellationReason } from '@mc/shared';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { loadErrorMessage } from '../../api/error-messages';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Spinner } from '../../components/Spinner';
import { formatDateHeading, formatTime } from '../../lib/format';
import { CancelDialog } from './CancelDialog';
import { groupAppointments } from './groupAppointments';
import { useMyAppointments } from './queries';
import styles from './MyAppointmentsPage.module.css';

type ListKind = 'upcoming' | 'past' | 'cancelled';

type CancelOutcome =
  { kind: 'cancelled'; appointment: AppointmentDto } | { kind: 'problem'; message: string };

const CANCELLATION_REASONS: Record<CancellationReason, string> = {
  patient_cancelled: 'Cancelled by you',
  doctor_day_off: 'Cancelled because the doctor is unavailable that day',
};

function AppointmentSection({ heading, children }: { heading: string; children: ReactNode }) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{heading}</h2>
      {children}
    </section>
  );
}

interface AppointmentListProps {
  kind: ListKind;
  appointments: AppointmentDto[];
  clinicTimeZone: string;
  onCancel?(appointment: AppointmentDto): void;
}

/** Ruled rows like the slot list: time in the margin column, then who and when. */
function AppointmentList({ kind, appointments, clinicTimeZone, onCancel }: AppointmentListProps) {
  return (
    <ul className={`${styles.list} ${styles[kind]}`}>
      {appointments.map((appointment) => {
        const { slot } = appointment;
        const startTime = formatTime(slot.startsAt, clinicTimeZone);
        const dateHeading = formatDateHeading(slot.localDate);

        return (
          <li key={appointment.id} className={styles.item}>
            <span className={styles.time}>
              <span className={styles.startTime}>{startTime}</span>
              <span className={styles.endTime}>
                until {formatTime(slot.endsAt, clinicTimeZone)}
              </span>
            </span>

            <span className={styles.details}>
              <span className={styles.doctor}>
                {slot.doctor.fullName}, {slot.doctor.specialty}
              </span>
              <span>{dateHeading}</span>
              {appointment.cancellationReason && (
                <span className={styles.status}>
                  {CANCELLATION_REASONS[appointment.cancellationReason]}
                </span>
              )}
            </span>

            {onCancel && (
              <button
                type="button"
                className={`button-secondary ${styles.action}`}
                aria-label={`Cancel appointment with ${slot.doctor.fullName} on ${dateHeading} at ${startTime}`}
                onClick={() => onCancel(appointment)}
              >
                Cancel appointment
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function cancelledMessage(appointment: AppointmentDto, clinicTimeZone: string): string {
  const { slot } = appointment;
  const startTime = formatTime(slot.startsAt, clinicTimeZone);

  return (
    `Appointment cancelled: ${formatDateHeading(slot.localDate)} at ${startTime} ` +
    `with ${slot.doctor.fullName}.`
  );
}

export function MyAppointmentsPage() {
  const appointmentsQuery = useMyAppointments();
  const [appointmentToCancel, setAppointmentToCancel] = useState<AppointmentDto | null>(null);
  const [outcome, setOutcome] = useState<CancelOutcome | null>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);

  // After the dialog closes, focus goes to the result: the row that opened the dialog has
  // moved to another list (or is about to).
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  if (appointmentsQuery.isPending) {
    return (
      <>
        <h1>My appointments</h1>
        <Spinner label="Loading your appointments…" />
      </>
    );
  }

  // A failed background refresh keeps showing the last list; only a first load shows the error.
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
  const { upcoming, past, cancelled } = groupAppointments(
    appointments,
    new Date(appointmentsQuery.dataUpdatedAt),
  );

  function openCancel(appointment: AppointmentDto) {
    setOutcome(null);
    setAppointmentToCancel(appointment);
  }

  function handleCancelled(appointment: AppointmentDto) {
    setAppointmentToCancel(null);
    setOutcome({ kind: 'cancelled', appointment });
  }

  function handleProblem(message: string) {
    setAppointmentToCancel(null);
    setOutcome({ kind: 'problem', message });
  }

  return (
    <>
      <h1>My appointments</h1>

      {outcome?.kind === 'problem' && (
        <div
          ref={outcomeRef}
          role="alert"
          tabIndex={-1}
          className={`error-message ${styles.outcome}`}
        >
          {outcome.message}
        </div>
      )}

      {/* Not a live region: focus moves here, so a screen reader reads it exactly once. */}
      {outcome?.kind === 'cancelled' && (
        <div ref={outcomeRef} tabIndex={-1} className={`notice ${styles.outcome}`}>
          {cancelledMessage(outcome.appointment, clinicTimeZone)}
        </div>
      )}

      <div className={styles.sections}>
        <AppointmentSection heading="Upcoming">
          {upcoming.length > 0 ? (
            <AppointmentList
              kind="upcoming"
              appointments={upcoming}
              clinicTimeZone={clinicTimeZone}
              onCancel={openCancel}
            />
          ) : (
            <EmptyState title="You have no upcoming appointments.">
              <Link to="/slots">Find an open slot</Link> to book one.
            </EmptyState>
          )}
        </AppointmentSection>

        <AppointmentSection heading="Past">
          {past.length > 0 ? (
            <AppointmentList kind="past" appointments={past} clinicTimeZone={clinicTimeZone} />
          ) : (
            <EmptyState title="No past appointments yet.">
              Appointments move here once their time has passed.
            </EmptyState>
          )}
        </AppointmentSection>

        <AppointmentSection heading="Cancelled">
          {cancelled.length > 0 ? (
            <AppointmentList
              kind="cancelled"
              appointments={cancelled}
              clinicTimeZone={clinicTimeZone}
            />
          ) : (
            <EmptyState title="No cancelled appointments." />
          )}
        </AppointmentSection>
      </div>

      {appointmentToCancel && (
        <CancelDialog
          key={appointmentToCancel.id}
          appointment={appointmentToCancel}
          clinicTimeZone={clinicTimeZone}
          onClose={() => setAppointmentToCancel(null)}
          onCancelled={handleCancelled}
          onProblem={handleProblem}
        />
      )}
    </>
  );
}
