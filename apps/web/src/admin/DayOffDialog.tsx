import { IsoDate } from '@mc/shared';
import type { AffectedAppointmentDto, DayOffPreviewResponse, DoctorDto } from '@mc/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { loadErrorMessage } from '../api/error-messages';
import { toSearchString } from '../api/search-string';
import { Dialog } from '../components/Dialog';
import { Spinner } from '../components/Spinner';
import { formatCount, formatDateHeading, formatTime } from '../lib/format';
import { formatWorkingDays } from './doctor-schedule';
import { useDayOffPreview, useMarkDayOff } from './queries';
import styles from './DayOffDialog.module.css';

interface DayOffDialogProps {
  doctor: DoctorDto;
  clinicTimeZone: string;
  /** The clinic's today: a day off can be today or later. */
  minDate: string;
  onClose(): void;
}

/** What the dialog shows under the date field, before anything is confirmed. */
type PreviewView =
  | { kind: 'noDate' }
  | { kind: 'loading' }
  | { kind: 'problem'; message: string }
  | { kind: 'loadFailed'; error: unknown }
  | { kind: 'impact'; preview: DayOffPreviewResponse };

type Recorded =
  | { kind: 'withList'; date: string; cancelled: AffectedAppointmentDto[] }
  // A retry found the day off already saved: the first request went through, but its answer
  // (the list of cancelled appointments) never arrived.
  | { kind: 'withoutList'; date: string };

const PAST_DATE_MESSAGE = 'That date is in the past.';

const IMPACT_CHANGED_MESSAGE =
  'New bookings arrived since you opened this preview. Review the updated list before confirming.';

function alreadyOffMessage(doctor: DoctorDto): string {
  return `${doctor.fullName} is already off that day.`;
}

// Answers that settle whether this day can be taken off, so trying again can't change them.
function problemMessageFor(error: unknown, doctor: DoctorDto): string | null {
  if (!(error instanceof ApiError)) return null;

  switch (error.code) {
    case 'DATE_IN_PAST':
      return PAST_DATE_MESSAGE;
    case 'NOT_A_WORKING_DAY':
      return `${doctor.fullName} doesn't work on that day.`;
    case 'DAY_OFF_EXISTS':
      return alreadyOffMessage(doctor);
    default:
      return null;
  }
}

interface PreviewViewInput {
  date: string;
  minDate: string;
  doctor: DoctorDto;
  previewQuery: UseQueryResult<DayOffPreviewResponse>;
  markDayOffError: unknown;
}

function previewViewFor({
  date,
  minDate,
  doctor,
  previewQuery,
  markDayOffError,
}: PreviewViewInput): PreviewView {
  if (!IsoDate.safeParse(date).success) return { kind: 'noDate' };

  // Checked here too, so a past date gets its answer without a round trip.
  if (date < minDate) return { kind: 'problem', message: PAST_DATE_MESSAGE };

  // The confirm request's answer is the newest one, so it wins over the preview's.
  const problem =
    problemMessageFor(markDayOffError, doctor) ?? problemMessageFor(previewQuery.error, doctor);

  if (problem) return { kind: 'problem', message: problem };

  if (previewQuery.data?.alreadyOff) return { kind: 'problem', message: alreadyOffMessage(doctor) };

  if (previewQuery.data) return { kind: 'impact', preview: previewQuery.data };

  if (previewQuery.isError) return { kind: 'loadFailed', error: previewQuery.error };

  return { kind: 'loading' };
}

function impactHeading(affectedCount: number): string {
  return affectedCount > 0
    ? `${formatCount(affectedCount, 'appointment')} will be cancelled`
    : 'No appointments are booked that day.';
}

function confirmButtonLabel(
  affectedCount: number,
  isPending: boolean,
  outcomeUnknown: boolean,
): string {
  if (isPending) return 'Marking day off…';

  if (outcomeUnknown) return 'Try again';

  return affectedCount > 0
    ? `Mark day off and cancel ${formatCount(affectedCount, 'appointment')}`
    : 'Mark day off';
}

interface AffectedListProps {
  appointments: AffectedAppointmentDto[];
  clinicTimeZone: string;
  /** After confirming, the email and phone become links, ready for contacting the patients. */
  linkContacts?: boolean;
}

function AffectedList({ appointments, clinicTimeZone, linkContacts = false }: AffectedListProps) {
  return (
    <ul className={styles.affected}>
      {appointments.map(({ appointmentId, startsAt, patient }) => (
        <li key={appointmentId} className={styles.affectedItem}>
          <span className={styles.time}>{formatTime(startsAt, clinicTimeZone)}</span>
          <span className={styles.patient}>
            <span className={styles.patientName}>{patient.fullName}</span>
            {linkContacts ? (
              <>
                <a href={`mailto:${patient.email}`}>{patient.email}</a>
                <a href={`tel:${patient.phone.replace(/[^\d+]/g, '')}`}>{patient.phone}</a>
              </>
            ) : (
              <>
                <span>{patient.email}</span>
                <span>{patient.phone}</span>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface RecordedViewProps {
  recorded: Recorded;
  doctor: DoctorDto;
  clinicTimeZone: string;
  onDone(): void;
}

/** The result, which replaces the form; focus moves to its heading. */
function RecordedView({ recorded, doctor, clinicTimeZone, onDone }: RecordedViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const dayOff = `${doctor.fullName} is off on ${formatDateHeading(recorded.date)}.`;
  const cancelledOnThatDay = `/admin/appointments${toSearchString({
    date: recorded.date,
    doctorId: doctor.id,
    status: 'cancelled',
  })}`;
  const hasList = recorded.kind === 'withList' && recorded.cancelled.length > 0;

  return (
    <div>
      <h3 ref={headingRef} tabIndex={-1} className={styles.recordedHeading}>
        {hasList ? 'Day off recorded. Contact these patients:' : 'Day off recorded.'}
      </h3>

      {recorded.kind === 'withList' && hasList && (
        <>
          <p className={styles.explanation}>
            {dayOff} These appointments were cancelled, and the patients haven&apos;t been told yet.
          </p>
          <AffectedList
            appointments={recorded.cancelled}
            clinicTimeZone={clinicTimeZone}
            linkContacts
          />
        </>
      )}

      {recorded.kind === 'withList' && !hasList && (
        <p className={styles.explanation}>{dayOff} No appointments needed cancelling.</p>
      )}

      {recorded.kind === 'withoutList' && (
        <p className={styles.explanation}>
          {dayOff} The connection dropped before the list of cancelled appointments arrived. You can
          find them on the Appointments page.
        </p>
      )}

      <div className={styles.actions}>
        <button type="button" className="button-primary" onClick={onDone}>
          Done
        </button>
        {(hasList || recorded.kind === 'withoutList') && (
          <Link to={cancelledOnThatDay}>See the cancelled appointments</Link>
        )}
      </div>
    </div>
  );
}

/**
 * Marks a day off in two steps: choosing a date shows exactly which appointments it would
 * cancel, and only confirming changes anything. The confirmation sends the appointments the
 * admin saw; if a patient booked that day in the meantime, nothing changes and the updated
 * list is shown for review.
 */
export function DayOffDialog({ doctor, clinicTimeZone, minDate, onClose }: DayOffDialogProps) {
  const dateId = useId();
  const dateHintId = useId();
  const [date, setDate] = useState('');
  const [recorded, setRecorded] = useState<Recorded | null>(null);

  const dateToPreview = IsoDate.safeParse(date).success && date >= minDate ? date : null;
  const previewQuery = useDayOffPreview(doctor.id, dateToPreview);
  const markDayOff = useMarkDayOff(doctor.id);

  const view = previewViewFor({
    date,
    minDate,
    doctor,
    previewQuery,
    markDayOffError: markDayOff.error,
  });
  const impactChanged =
    markDayOff.error instanceof ApiError && markDayOff.error.code === 'DAY_OFF_IMPACT_CHANGED';
  // No answer, or an unexpected one: the day off may or may not have been saved.
  const outcomeUnknown =
    markDayOff.isError && !impactChanged && problemMessageFor(markDayOff.error, doctor) === null;

  function changeDate(event: ChangeEvent<HTMLInputElement>) {
    // An answer about the previous date says nothing about this one.
    markDayOff.reset();
    setDate(event.target.value);
  }

  function confirmDayOff(preview: DayOffPreviewResponse) {
    const retryingAfterUnknownOutcome = outcomeUnknown;
    const expectedAppointmentIds = preview.affected.map(({ appointmentId }) => appointmentId);

    markDayOff.mutate(
      { date: preview.date, expectedAppointmentIds },
      {
        onSuccess: (response) => {
          setRecorded({ kind: 'withList', date: preview.date, cancelled: response.cancelled });
        },
        onError: (error) => {
          if (!(error instanceof ApiError)) return;

          // "Already off" in answer to a retry means the first request went through.
          if (retryingAfterUnknownOutcome && error.code === 'DAY_OFF_EXISTS') {
            setRecorded({ kind: 'withoutList', date: preview.date });
            return;
          }

          // The day changed since the preview was loaded: show what it looks like now.
          const dayChanged =
            error.code === 'DAY_OFF_IMPACT_CHANGED' || problemMessageFor(error, doctor) !== null;

          if (dayChanged) void previewQuery.refetch();
        },
      },
    );
  }

  return (
    <Dialog
      open
      title={`Mark a day off for ${doctor.fullName}`}
      onClose={onClose}
      dismissible={!markDayOff.isPending}
    >
      {recorded ? (
        <RecordedView
          recorded={recorded}
          doctor={doctor}
          clinicTimeZone={clinicTimeZone}
          onDone={onClose}
        />
      ) : (
        <>
          <p className={styles.intro}>
            Choose the day. You&apos;ll see which appointments it cancels before anything changes.
          </p>

          <div className={`field ${styles.dateField}`}>
            <label htmlFor={dateId}>Date</label>
            <input
              id={dateId}
              type="date"
              min={minDate}
              value={date}
              onChange={changeDate}
              aria-describedby={dateHintId}
              disabled={markDayOff.isPending}
            />
            <span id={dateHintId} className={styles.hint}>
              Today or later, on a day {doctor.fullName} works (
              {formatWorkingDays(doctor.workingDays)}).
            </span>
          </div>

          {/* Kept on the page from the start, so screen readers read each new answer. */}
          <div role="status">
            {view.kind === 'problem' && <p className="error-message">{view.message}</p>}
            {view.kind === 'impact' && (
              <h3 className={styles.impactHeading}>
                {impactHeading(view.preview.affected.length)}
              </h3>
            )}
          </div>

          {view.kind === 'loading' && <Spinner label="Checking appointments on that day…" />}

          {view.kind === 'loadFailed' && (
            <div role="alert" className={`error-message ${styles.loadFailed}`}>
              <p>
                The appointments on that day couldn&apos;t be checked.{' '}
                {loadErrorMessage(view.error)}
              </p>
              <button
                type="button"
                className="button-secondary"
                onClick={() => void previewQuery.refetch()}
              >
                Try again
              </button>
            </div>
          )}

          {view.kind === 'impact' && (
            <>
              {impactChanged && (
                <p role="alert" className={`error-message ${styles.impactChanged}`}>
                  {IMPACT_CHANGED_MESSAGE}
                </p>
              )}

              {view.preview.affected.length > 0 && (
                <AffectedList
                  appointments={view.preview.affected}
                  clinicTimeZone={clinicTimeZone}
                />
              )}

              <p className={styles.consequence}>
                {view.preview.affected.length > 0
                  ? `${doctor.fullName}'s open slots that day close too. Patients aren't ` +
                    "notified automatically: after you confirm, you'll get this list to contact them."
                  : `${doctor.fullName}'s open slots that day will no longer be offered to patients.`}
              </p>

              {outcomeUnknown && (
                <p role="alert" className={`error-message ${styles.outcomeUnknown}`}>
                  We couldn&apos;t confirm the day off. Your connection or our server had a problem.
                  Trying again is safe.
                </p>
              )}

              <div className={styles.actions}>
                <button
                  type="button"
                  className={view.preview.affected.length > 0 ? 'button-danger' : 'button-primary'}
                  onClick={() => confirmDayOff(view.preview)}
                  disabled={markDayOff.isPending || previewQuery.isFetching}
                  aria-busy={markDayOff.isPending}
                >
                  {confirmButtonLabel(
                    view.preview.affected.length,
                    markDayOff.isPending,
                    outcomeUnknown,
                  )}
                </button>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={onClose}
                  disabled={markDayOff.isPending}
                >
                  Not now
                </button>
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
