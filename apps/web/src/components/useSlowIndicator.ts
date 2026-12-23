import { useEffect, useState } from 'react';

/**
 * True once `active` has stayed true for `delayMs`. Used to explain a long wait (the API
 * waking up from sleep) without flashing a message on every ordinary request.
 */
export function useSlowIndicator(active: boolean, delayMs = 3000): boolean {
  const [delayPassed, setDelayPassed] = useState(false);

  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(() => setDelayPassed(true), delayMs);

    return () => {
      clearTimeout(timer);
      setDelayPassed(false);
    };
  }, [active, delayMs]);

  return active && delayPassed;
}
