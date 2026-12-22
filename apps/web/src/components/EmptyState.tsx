import type { ReactNode } from 'react';
import styles from './StatePanel.module.css';

interface EmptyStateProps {
  title: string;
  /** What the person can do next, e.g. widen the filters. */
  children?: ReactNode;
  action?: ReactNode;
}

/** Shown in place of a list that has nothing in it. */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <div className={styles.panel}>
      <p className={styles.title}>{title}</p>
      {children && <div className={styles.body}>{children}</div>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
