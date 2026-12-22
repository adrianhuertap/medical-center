import type { SlotDto } from '@mc/shared';
import { useId } from 'react';
import { formatDateHeading, formatTime, formatTimeRange } from '../../lib/format';
import styles from './SlotList.module.css';

interface SlotListProps {
  slots: SlotDto[];
  clinicTimeZone: string;
  onSelect(slot: SlotDto): void;
}

// The API returns slots in time order, so grouping keeps both days and times in order.
function groupByDate(slots: SlotDto[]): [string, SlotDto[]][] {
  const slotsByDate = new Map<string, SlotDto[]>();

  for (const slot of slots) {
    const slotsOnDate = slotsByDate.get(slot.localDate) ?? [];
    slotsOnDate.push(slot);
    slotsByDate.set(slot.localDate, slotsOnDate);
  }

  return [...slotsByDate.entries()];
}

function DaySection({
  localDate,
  slots,
  clinicTimeZone,
  onSelect,
}: SlotListProps & { localDate: string }) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.dayHeading}>
        {formatDateHeading(localDate)}
      </h2>

      <ul className={styles.rows}>
        {slots.map((slot) => {
          const timeRange = formatTimeRange(slot.startsAt, slot.endsAt, clinicTimeZone);
          const { fullName, specialty } = slot.doctor;

          return (
            <li key={slot.id}>
              <button
                type="button"
                className={styles.slot}
                aria-label={`Book ${timeRange} with ${fullName}, ${specialty}`}
                onClick={() => onSelect(slot)}
              >
                <span className={styles.time}>
                  <span className={styles.startTime}>
                    {formatTime(slot.startsAt, clinicTimeZone)}
                  </span>
                  <span className={styles.endTime}>
                    until {formatTime(slot.endsAt, clinicTimeZone)}
                  </span>
                </span>
                <span className={styles.doctor}>
                  <span className={styles.doctorName}>{fullName}</span>
                  <span className={styles.specialty}>{specialty}</span>
                </span>
                <span className={styles.action} aria-hidden="true">
                  Book
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Open slots as the rows of an appointment book: one section per day, one row per slot,
 * the time in the margin. Choosing a row opens the booking confirmation.
 */
export function SlotList({ slots, clinicTimeZone, onSelect }: SlotListProps) {
  return (
    <div className={styles.days}>
      {groupByDate(slots).map(([localDate, slotsOnDate]) => (
        <DaySection
          key={localDate}
          localDate={localDate}
          slots={slotsOnDate}
          clinicTimeZone={clinicTimeZone}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
