import type { DoctorDto } from '@mc/shared';
import { useState } from 'react';
import { loadErrorMessage } from '../api/error-messages';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { Spinner } from '../components/Spinner';
import { clinicToday, formatCount } from '../lib/format';
import { useDoctors } from '../patient/slots/queries';
import { AdminTable } from './AdminTable';
import { DayOffDialog } from './DayOffDialog';
import { formatShiftHours, formatWorkingDays, shiftName } from './doctor-schedule';
import tableStyles from './AdminTable.module.css';
import styles from './DoctorsPage.module.css';

interface DayOffTarget {
  doctor: DoctorDto;
  /** The clinic's today when the dialog was opened: the earliest date it offers. */
  minDate: string;
}

interface DoctorsTableProps {
  doctors: DoctorDto[];
  onMarkDayOff(doctor: DoctorDto): void;
}

function DoctorsTable({ doctors, onMarkDayOff }: DoctorsTableProps) {
  return (
    <AdminTable caption={`${formatCount(doctors.length, 'doctor')}, with the days they work`}>
      <thead>
        <tr>
          <th scope="col">Doctor</th>
          <th scope="col">Specialty</th>
          <th scope="col">Shift</th>
          <th scope="col">Working days</th>
          <th scope="col">
            <span className="visually-hidden">Day off</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {doctors.map((doctor) => (
          <tr key={doctor.id}>
            <th scope="row" className={styles.doctor}>
              {doctor.fullName}
            </th>
            <td>{doctor.specialty}</td>
            <td>
              {shiftName(doctor.shift)}
              <span className={tableStyles.secondary}>{formatShiftHours(doctor.shift)}</span>
            </td>
            <td>{formatWorkingDays(doctor.workingDays)}</td>
            <td className={styles.action}>
              <button
                type="button"
                className="button-secondary"
                aria-label={`Mark day off for ${doctor.fullName}`}
                onClick={() => onMarkDayOff(doctor)}
              >
                Mark day off
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </AdminTable>
  );
}

export function DoctorsPage() {
  const doctorsQuery = useDoctors();
  const [dayOffTarget, setDayOffTarget] = useState<DayOffTarget | null>(null);

  if (doctorsQuery.isPending) {
    return (
      <>
        <h1>Doctors</h1>
        <Spinner label="Loading doctors…" />
      </>
    );
  }

  if (!doctorsQuery.data) {
    return (
      <>
        <h1>Doctors</h1>
        <ErrorState
          title="The doctors couldn't be loaded."
          message={loadErrorMessage(doctorsQuery.error)}
          onRetry={() => void doctorsQuery.refetch()}
        />
      </>
    );
  }

  const { doctors, clinicTimeZone } = doctorsQuery.data;

  function openDayOff(doctor: DoctorDto) {
    // The clock is read here, in the click handler, so rendering stays pure.
    setDayOffTarget({ doctor, minDate: clinicToday(new Date(), clinicTimeZone) });
  }

  return (
    <>
      <h1>Doctors</h1>
      <p className={styles.intro}>
        When a doctor can&apos;t come in, mark the day off. You&apos;ll see which appointments it
        cancels before anything changes.
      </p>

      {doctors.length > 0 ? (
        <DoctorsTable doctors={doctors} onMarkDayOff={openDayOff} />
      ) : (
        <EmptyState title="No doctors have been added yet." />
      )}

      {dayOffTarget && (
        <DayOffDialog
          key={dayOffTarget.doctor.id}
          doctor={dayOffTarget.doctor}
          clinicTimeZone={clinicTimeZone}
          minDate={dayOffTarget.minDate}
          onClose={() => setDayOffTarget(null)}
        />
      )}
    </>
  );
}
