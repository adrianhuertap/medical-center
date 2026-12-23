import type { AvailableSlotsQuery, DoctorDto } from '@mc/shared';
import { useId } from 'react';
import type { SubmitEvent } from 'react';
import styles from '../../components/FilterBar.module.css';

interface SlotFiltersProps {
  filters: AvailableSlotsQuery;
  onChange(next: AvailableSlotsQuery): void;
  specialties: string[];
  doctors: DoctorDto[];
  /** The clinic's today: earlier dates can't have open slots. */
  minDate?: string;
  /** The doctor list failed to load, so only the date can be chosen. */
  choicesUnavailable: boolean;
}

export function SlotFilters({
  filters,
  onChange,
  specialties,
  doctors,
  minDate,
  choicesUnavailable,
}: SlotFiltersProps) {
  const specialtyId = useId();
  const doctorId = useId();
  const dateId = useId();

  // The doctor list narrows to the chosen specialty.
  const doctorsToOffer = filters.specialty
    ? doctors.filter((doctor) => doctor.specialty === filters.specialty)
    : doctors;
  const hasFilters = Object.values(filters).some(Boolean);

  function update(name: keyof AvailableSlotsQuery, value: string) {
    onChange({ ...filters, [name]: value || undefined });
  }

  // Every change applies at once; there is nothing to submit.
  function preventSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form className={styles.filters} aria-label="Filter available slots" onSubmit={preventSubmit}>
      <div className="field">
        <label htmlFor={specialtyId}>Specialty</label>
        <select
          id={specialtyId}
          value={filters.specialty ?? ''}
          onChange={(event) => update('specialty', event.target.value)}
          disabled={choicesUnavailable}
        >
          <option value="">Any specialty</option>
          {specialties.map((specialty) => (
            <option key={specialty} value={specialty}>
              {specialty}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor={doctorId}>Doctor</label>
        <select
          id={doctorId}
          value={filters.doctorId ?? ''}
          onChange={(event) => update('doctorId', event.target.value)}
          disabled={choicesUnavailable}
        >
          <option value="">Any doctor</option>
          {doctorsToOffer.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.fullName}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor={dateId}>Date</label>
        <input
          id={dateId}
          type="date"
          min={minDate}
          value={filters.date ?? ''}
          onChange={(event) => update('date', event.target.value)}
        />
      </div>

      <button
        type="button"
        className={`button-secondary ${styles.clear}`}
        onClick={() => onChange({})}
        disabled={!hasFilters}
      >
        Clear filters
      </button>

      {choicesUnavailable && (
        <p className={styles.note}>
          The specialty and doctor lists couldn&apos;t be loaded. You can still choose a date.
        </p>
      )}
    </form>
  );
}
