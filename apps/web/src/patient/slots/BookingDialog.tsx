import type { AppointmentDto, SlotDto } from '@mc/shared';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import { formatDateHeading, formatTimeRange } from '../../lib/format';
import { useBookSlot } from './queries';
import styles from './BookingDialog.module.css';

interface BookingDialogProps {
  slot: SlotDto;
  clinicTimeZone: string;
  onClose(): void;
  /** The slot can no longer be booked; the message says why. */
  onConflict(message: string): void;
  onBooked(appointment: AppointmentDto): void;
}

const TAKEN_MESSAGE = 'This slot was just taken by another patient. The list has been refreshed.';
const NO_LONGER_AVAILABLE_MESSAGE =
  'This slot is no longer available. The list has been refreshed.';
const ALREADY_STARTED_MESSAGE = 'This slot has already started. The list has been refreshed.';

// Answers where the slot itself can't be booked any more, so trying again can't help.
function conflictMessageFor(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;

  switch (error.code) {
    case 'SLOT_TAKEN':
      return TAKEN_MESSAGE;
    case 'SLOT_UNAVAILABLE':
    case 'SLOT_NOT_FOUND':
      return NO_LONGER_AVAILABLE_MESSAGE;
    case 'SLOT_IN_PAST':
      return ALREADY_STARTED_MESSAGE;
    default:
      return null;
  }
}

function confirmButtonLabel(isPending: boolean, outcomeUnknown: boolean): string {
  if (isPending) return 'Booking…';

  return outcomeUnknown ? 'Try again' : 'Confirm booking';
}

/**
 * Confirms one booking. The idempotency key is created once, when the dialog opens, and
 * every retry from this dialog resends it: if the first request did reach the server, the
 * retry gets that same appointment back instead of a second booking.
 */
export function BookingDialog({
  slot,
  clinicTimeZone,
  onClose,
  onConflict,
  onBooked,
}: BookingDialogProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const bookSlot = useBookSlot();

  // No answer, or an unexpected one: the booking may or may not exist.
  const outcomeUnknown = bookSlot.isError && conflictMessageFor(bookSlot.error) === null;

  function confirmBooking() {
    bookSlot.mutate(
      { slotId: slot.id, idempotencyKey },
      {
        onSuccess: onBooked,
        onError: (error) => {
          const conflictMessage = conflictMessageFor(error);

          if (conflictMessage) onConflict(conflictMessage);
        },
      },
    );
  }

  return (
    <Dialog open title="Confirm your booking" onClose={onClose} dismissible={!bookSlot.isPending}>
      <dl className={styles.details}>
        <dt>Date</dt>
        <dd>{formatDateHeading(slot.localDate)}</dd>
        <dt>Time</dt>
        <dd>{formatTimeRange(slot.startsAt, slot.endsAt, clinicTimeZone)}</dd>
        <dt>Doctor</dt>
        <dd>
          {slot.doctor.fullName}, {slot.doctor.specialty}
        </dd>
      </dl>

      {outcomeUnknown && (
        <p role="alert" className="error-message">
          We couldn&apos;t confirm your booking. Your connection or our server had a problem. Trying
          again is safe: you won&apos;t be booked twice.
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className="button-primary"
          onClick={confirmBooking}
          disabled={bookSlot.isPending}
          aria-busy={bookSlot.isPending}
        >
          {confirmButtonLabel(bookSlot.isPending, outcomeUnknown)}
        </button>
        <button
          type="button"
          className="button-secondary"
          onClick={onClose}
          disabled={bookSlot.isPending}
        >
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
