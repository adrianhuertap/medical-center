import styles from './StatePanel.module.css';

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?(): void;
}

/** Shown in place of a list that failed to load, with a way to try again. */
export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className={`${styles.panel} ${styles.error}`}>
      <p className={styles.title}>{title}</p>
      <p className={styles.body}>{message}</p>
      {onRetry && (
        <div className={styles.action}>
          <button type="button" className="button-secondary" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
