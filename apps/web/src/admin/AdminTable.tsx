import { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './AdminTable.module.css';

interface AdminTableProps {
  /** Says what the table lists; it also names the scrollable region. */
  caption: string;
  /** The table's <thead> and <tbody>. */
  children: ReactNode;
}

/**
 * A ruled table that scrolls sideways when the screen is too narrow for its columns. The
 * scrolling region can take focus, so it can be scrolled from the keyboard too.
 */
export function AdminTable({ caption, children }: AdminTableProps) {
  const captionId = useId();

  return (
    <div role="region" aria-labelledby={captionId} tabIndex={0} className={styles.scroll}>
      <table className={styles.table}>
        <caption id={captionId} className={styles.caption}>
          {caption}
        </caption>
        {children}
      </table>
    </div>
  );
}
