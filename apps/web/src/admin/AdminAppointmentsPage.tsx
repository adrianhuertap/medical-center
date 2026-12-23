import { AppointmentStatus } from '@mc/shared';
import type {
  AdminAppointmentDto,
  AdminAppointmentsQuery,
  AdminAppointmentsResponse,
  CancellationReason,
  DoctorDto,
} from '@mc/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { useId } from 'react';
import type { SubmitEvent } from 'react';
import { loadErrorMessage } from '../api/error-messages';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { Spinner } from '../components/Spinner';
import { formatCount, formatShortDate, formatTime } from '../lib/format';
import { useDoctors } from '../patient/slots/queries';
import { AdminTable } from './AdminTable';
import { useAdminAppointments } from './queries';
import { useAdminAppointmentFilters } from './useAdminAppointmentFilters';
import filterStyles from '../components/FilterBar.module.css';
import tableStyles from './AdminTable.module.css';
import styles from './AdminAppointmentsPage.module.css';

const CANCELLATION_LABELS: Record<CancellationReason, string> = {
  patient_cancelled: 'Cancelled by patient',
  doctor_day_off: 'Cancelled: doctor day off',
};

function statusLabel(appointment: AdminAppointmentDto): string {
  if (appointment.status === 'confirmed') return 'Confirmed';

  return appointment.cancellationReason
    ? CANCELLATION_LABELS[appointment.cancellationReason]
    : 'Cancelled';
}

interface AppointmentFiltersProps {
  filters: AdminAppointmentsQuery;
  onChange(next: AdminAppointmentsQuery): void;
  doctors: DoctorDto[];
  /** The doctor list failed to load, so only the date and status can be chosen. */
  doctorsUnavailable: boolean;
}

function AppointmentFilters({
  filters,
  onChange,
  doctors,
  doctorsUnavailable,
}: AppointmentFiltersProps) {
  const dateId = useId();
  const doctorId = useId();
  const statusId = useId();
  const hasFilters = Object.values(filters).some(Boolean);

  function update(name: keyof AdminAppointmentsQuery, value: string) {
    onChange({ ...filters, [name]: value || undefined });
  }

  // Every change applies at once; there is nothing to submit.
  function preventSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form
      className={filterStyles.filters}
      aria-label="Filter appointments"
      onSubmit={preventSubmit}
    >
      <div className="field">
        <label htmlFor={dateId}>Date</label>
        <input
          id={dateId}
          type="date"
          value={filters.date ?? ''}
          onChange={(event) => update('date', event.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor={doctorId}>Doctor</label>
        <select
          id={doctorId}
          value={filters.doctorId ?? ''}
          onChange={(event) => update('doctorId', event.target.value)}
          disabled={doctorsUnavailable}
        >
          <option value="">Any doctor</option>
          {doctors.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.fullName}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor={statusId}>Status</label>
        <select
          id={statusId}
          value={filters.status ?? ''}
          onChange={(event) => update('status', event.target.value)}
        >
          <option value="">Any status</option>
          <option value={AppointmentStatus.enum.confirmed}>Confirmed</option>
          <option value={AppointmentStatus.enum.cancelled}>Cancelled</option>
        </select>
      </div>

      <button
        type="button"
        className={`button-secondary ${filterStyles.clear}`}
        onClick={() => onChange({})}
        disabled={!hasFilters}
      >
        Clear filters
      </button>

      {doctorsUnavailable && (
        <p className={filterStyles.note}>
          The doctor list couldn&apos;t be loaded. You can still filter by date and status.
        </p>
      )}
    </form>
  );
}

interface AppointmentsTableProps {
  appointments: AdminAppointmentDto[];
  clinicTimeZone: string;
  caption: string;
}

function AppointmentsTable({ appointments, clinicTimeZone, caption }: AppointmentsTableProps) {
  return (
    <AdminTable caption={caption}>
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Doctor</th>
          <th scope="col">Patient</th>
          <th scope="col">Medical ID</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {appointments.map((appointment) => {
          const { slot, patient } = appointment;
          const isCancelled = appointment.status === 'cancelled';

          return (
            <tr key={appointment.id} className={isCancelled ? styles.cancelled : undefined}>
              <td>
                <span className={`${tableStyles.primary} ${styles.startTime}`}>
                  {formatTime(slot.startsAt, clinicTimeZone)}
                </span>
                <span className={tableStyles.secondary}>{formatShortDate(slot.localDate)}</span>
              </td>
              <td>
                <span className={tableStyles.primary}>{slot.doctor.fullName}</span>
                <span className={tableStyles.secondary}>{slot.doctor.specialty}</span>
              </td>
              <td>
                <span className={tableStyles.primary}>{patient.fullName}</span>
                <span className={tableStyles.secondary}>{patient.email}</span>
                <span className={tableStyles.secondary}>{patient.phone}</span>
              </td>
              <td>{patient.medicalId}</td>
              <td className={styles.status}>{statusLabel(appointment)}</td>
            </tr>
          );
        })}
      </tbody>
    </AdminTable>
  );
}

interface AppointmentResultsProps {
  appointmentsQuery: UseQueryResult<AdminAppointmentsResponse>;
  hasFilters: boolean;
  onClearFilters(): void;
}

function AppointmentResults({
  appointmentsQuery,
  hasFilters,
  onClearFilters,
}: AppointmentResultsProps) {
  if (appointmentsQuery.isPending) return <Spinner label="Loading appointments…" />;

  // A failed background refresh keeps showing the last list; only a first load shows the error.
  if (!appointmentsQuery.data) {
    return (
      <ErrorState
        title="Appointments couldn't be loaded."
        message={loadErrorMessage(appointmentsQuery.error)}
        onRetry={() => void appointmentsQuery.refetch()}
      />
    );
  }

  const { appointments, clinicTimeZone } = appointmentsQuery.data;

  if (appointments.length === 0 && hasFilters) {
    return (
      <EmptyState
        title="No appointments match these filters."
        action={
          <button type="button" className="button-secondary" onClick={onClearFilters}>
            Clear filters
          </button>
        }
      >
        Try another date, doctor or status, or clear the filters to see every appointment.
      </EmptyState>
    );
  }

  if (appointments.length === 0) {
    return (
      <EmptyState title="No appointments have been booked yet.">
        Bookings appear here as soon as patients make them.
      </EmptyState>
    );
  }

  const count = formatCount(appointments.length, 'appointment');

  return (
    <AppointmentsTable
      appointments={appointments}
      clinicTimeZone={clinicTimeZone}
      caption={hasFilters ? `${count} matching the filters` : count}
    />
  );
}

export function AdminAppointmentsPage() {
  const [filters, setFilters] = useAdminAppointmentFilters();
  const doctorsQuery = useDoctors();
  const appointmentsQuery = useAdminAppointments(filters);
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <h1>Appointments</h1>

      <AppointmentFilters
        filters={filters}
        onChange={setFilters}
        doctors={doctorsQuery.data?.doctors ?? []}
        doctorsUnavailable={doctorsQuery.isError}
      />

      <AppointmentResults
        appointmentsQuery={appointmentsQuery}
        hasFilters={hasFilters}
        onClearFilters={() => setFilters({})}
      />
    </>
  );
}
