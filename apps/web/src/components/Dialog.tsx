import { useEffect, useId, useRef } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import styles from './Dialog.module.css';

interface DialogProps {
  open: boolean;
  title: string;
  onClose(): void;
  /** False while work is in progress that must not be abandoned, such as a booking request. */
  dismissible?: boolean;
  children: ReactNode;
}

/**
 * A modal dialog on the native <dialog> element: the browser traps focus inside it, hides the
 * rest of the page from assistive technology, and maps Escape to `onClose`. It opens and
 * closes only through `open`, so it always matches the caller's state.
 */
export function Dialog({ open, title, onClose, dismissible = true, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog || !open) return;

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();

    return () => {
      dialog.close();

      // Back to the control that opened the dialog, if it is still on the page.
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();

    if (dismissible) onClose();
  }

  // Some browsers close a modal on a repeated Escape even when the cancel was prevented.
  function handleClose() {
    if (!open || dialogRef.current?.open) return;

    if (dismissible) onClose();
    else dialogRef.current?.showModal();
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <button type="button" className="button-quiet" onClick={onClose} disabled={!dismissible}>
          Close
        </button>
      </div>
      <div className={styles.body}>{children}</div>
    </dialog>
  );
}
