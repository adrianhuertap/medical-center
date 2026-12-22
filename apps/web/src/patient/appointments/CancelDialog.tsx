import type { AppointmentDto } from '@mc/shared';
import { ApiError } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import { formatDateHeading, formatTime } from '../../lib/format';
import { useCancelAppointment } from './queries';
import styles from './CancelDialog.module.css';

interface CancelDialogProps {
  appointment: AppointmentDto;
  clinicTimeZone: string;
  onClose(): void;
  onCancelled(appointment: AppointmentDto): void;
  /** The appointment can't be cancelled (any more); the message says why. */
  onProblem(message: string): void;
}

const ALREADY_CANCELLED_MESSAGE = 'This appointment was already cancelled.';
const ALREADY_STARTED_MESSAGE = "This appointment has already started and can't be cancelled.";
const NOT_FOUND_MESSAGE = "This appointment can't be found. The list has been refreshed.";

// Answers that settle the question, so trying again can't change them.
function problemMessageFor(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;

  switch (error.code) {
    case 'ALREADY_CANCELLED':
      return ALREADY_CANCELLED_MESSAGE;
    case 'APPOINTMENT_IN_PAST':
      return ALREADY_STARTED_MESSAGE;
    case 'APPOINTMENT_NOT_FOUND':
      return NOT_FOUND_MESSAGE;
    default:
      return null;
  }
}

function confirmButtonLabel(isPending: boolean, outcomeUnknown: boolean): string {
  if (isPending) return 'Cancelling…';

  return outcomeUnknown ? 'Try again' : 'Yes, cancel it';
}

/**
 * Asks before cancelling. Trying again after an unknown outcome is safe: if the first
 * request went through, the server answers "already cancelled".
 */
export function CancelDialog({
  appointment,
  clinicTimeZone,
  onClose,
  onCancelled,
  onProblem,
}: CancelDialogProps) {
  const cancelAppointment = useCancelAppointment();
  const { slot } = appointment;

  // No answer, or an unexpected one: the appointment may or may not be cancelled.
  const outcomeUnknown =
    cancelAppointment.isError && problemMessageFor(cancelAppointment.error) === null;

  function confirmCancellation() {
    const retryingAfterUnknownOutcome = outcomeUnknown;

    cancelAppointment.mutate(appointment.id, {
      onSuccess: onCancelled,
      onError: (error) => {
        // "Already cancelled" in answer to a retry means the first request went through:
        // the patient asked for a cancellation and got one.
        const isAlreadyCancelled = error instanceof ApiError && error.code === 'ALREADY_CANCELLED';

        if (retryingAfterUnknownOutcome && isAlreadyCancelled) {
          onCancelled(appointment);
          return;
        }

        const problemMessage = problemMessageFor(error);

        if (problemMessage) onProblem(problemMessage);
      },
    });
  }

  return (
    <Dialog
      open
      title="Cancel appointment"
      onClose={onClose}
      dismissible={!cancelAppointment.isPending}
    >
      <p className={styles.question}>
        Cancel your appointment with {slot.doctor.fullName} on {formatDateHeading(slot.localDate)}{' '}
        at {formatTime(slot.startsAt, clinicTimeZone)}?
      </p>
      <p className={styles.consequence}>The time will be offered to other patients.</p>

      {outcomeUnknown && (
        <p role="alert" className="error-message">
          We couldn&apos;t confirm the cancellation. Your connection or our server had a problem.
          Trying again is safe.
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className="button-danger"
          onClick={confirmCancellation}
          disabled={cancelAppointment.isPending}
          aria-busy={cancelAppointment.isPending}
        >
          {confirmButtonLabel(cancelAppointment.isPending, outcomeUnknown)}
        </button>
        <button
          type="button"
          className="button-secondary"
          onClick={onClose}
          disabled={cancelAppointment.isPending}
        >
          Keep it
        </button>
      </div>
    </Dialog>
  );
}
