import type {
  AppointmentDto,
  AvailableSlotsQuery,
  AvailableSlotsResponse,
  SlotDto,
} from '@mc/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { loadErrorMessage } from '../../api/error-messages';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Spinner } from '../../components/Spinner';
import { clinicToday, formatDateHeading, formatTimeRange } from '../../lib/format';
import { BookingDialog } from './BookingDialog';
import { useAvailableSlots, useDoctors } from './queries';
import { SlotFilters } from './SlotFilters';
import { SlotList } from './SlotList';
import { useSlotFilters } from './useSlotFilters';
import styles from './SlotsPage.module.css';

type BookingOutcome =
  { kind: 'booked'; appointment: AppointmentDto } | { kind: 'conflict'; message: string };

interface SlotResultsProps {
  slotsQuery: UseQueryResult<AvailableSlotsResponse>;
  hasFilters: boolean;
  onClearFilters(): void;
  onSelect(slot: SlotDto): void;
}

function SlotResults({ slotsQuery, hasFilters, onClearFilters, onSelect }: SlotResultsProps) {
  if (slotsQuery.isPending) return <Spinner label="Loading available slots…" />;

  // A failed background refresh keeps showing the last list; only a first load shows the error.
  if (!slotsQuery.data) {
    return (
      <ErrorState
        title="Available slots couldn't be loaded."
        message={loadErrorMessage(slotsQuery.error)}
        onRetry={() => void slotsQuery.refetch()}
      />
    );
  }

  const { slots, clinicTimeZone } = slotsQuery.data;

  if (slots.length === 0 && hasFilters) {
    return (
      <EmptyState
        title="No available slots match these filters."
        action={
          <button type="button" className="button-secondary" onClick={onClearFilters}>
            Clear filters
          </button>
        }
      >
        Try another date or doctor, or clear the filters to see every open slot.
      </EmptyState>
    );
  }

  if (slots.length === 0) {
    return (
      <EmptyState title="There are no open slots right now.">
        New slots open every week. Check back soon.
      </EmptyState>
    );
  }

  return (
    <>
      <p className={styles.count}>
        {slots.length} open {slots.length === 1 ? 'slot' : 'slots'}
      </p>
      <SlotList slots={slots} clinicTimeZone={clinicTimeZone} onSelect={onSelect} />
    </>
  );
}

function bookedMessage(appointment: AppointmentDto, clinicTimeZone: string): string {
  const { slot } = appointment;
  const timeRange = formatTimeRange(slot.startsAt, slot.endsAt, clinicTimeZone);

  return (
    `Booked ${timeRange} on ${formatDateHeading(slot.localDate)} with ${slot.doctor.fullName}. ` +
    'You can see it in My appointments.'
  );
}

export function SlotsPage() {
  const [filters, setFilters] = useSlotFilters();
  const doctorsQuery = useDoctors();
  const slotsQuery = useAvailableSlots(filters);
  const [selectedSlot, setSelectedSlot] = useState<SlotDto | null>(null);
  const [outcome, setOutcome] = useState<BookingOutcome | null>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const clinicTimeZone = doctorsQuery.data?.clinicTimeZone ?? slotsQuery.data?.clinicTimeZone;
  // The latest server answer stands in for "now" (rendering stays pure); the slot list is
  // refreshed every 30 seconds, so this stays current.
  const lastAnswerAt = Math.max(slotsQuery.dataUpdatedAt, doctorsQuery.dataUpdatedAt);
  const minDate =
    clinicTimeZone && lastAnswerAt > 0
      ? clinicToday(new Date(lastAnswerAt), clinicTimeZone)
      : undefined;
  const hasFilters = Object.values(filters).some(Boolean);

  // After the dialog closes, focus goes to the result: the row that opened the dialog is
  // about to disappear from the refreshed list.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  function changeFilters(next: AvailableSlotsQuery) {
    setOutcome(null);
    setFilters(next);
  }

  function openBooking(slot: SlotDto) {
    setOutcome(null);
    setSelectedSlot(slot);
  }

  function handleConflict(message: string) {
    setSelectedSlot(null);
    setOutcome({ kind: 'conflict', message });
  }

  function handleBooked(appointment: AppointmentDto) {
    setSelectedSlot(null);
    setOutcome({ kind: 'booked', appointment });
  }

  return (
    <>
      <h1>Find a slot</h1>

      <SlotFilters
        filters={filters}
        onChange={changeFilters}
        specialties={doctorsQuery.data?.specialties ?? []}
        doctors={doctorsQuery.data?.doctors ?? []}
        minDate={minDate}
        choicesUnavailable={doctorsQuery.isError}
      />

      {outcome?.kind === 'conflict' && (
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
      {outcome?.kind === 'booked' && clinicTimeZone && (
        <div ref={outcomeRef} tabIndex={-1} className={`notice ${styles.outcome}`}>
          {bookedMessage(outcome.appointment, clinicTimeZone)}
        </div>
      )}

      <SlotResults
        slotsQuery={slotsQuery}
        hasFilters={hasFilters}
        onClearFilters={() => changeFilters({})}
        onSelect={openBooking}
      />

      {selectedSlot && clinicTimeZone && (
        <BookingDialog
          key={selectedSlot.id}
          slot={selectedSlot}
          clinicTimeZone={clinicTimeZone}
          onClose={() => setSelectedSlot(null)}
          onConflict={handleConflict}
          onBooked={handleBooked}
        />
      )}
    </>
  );
}
