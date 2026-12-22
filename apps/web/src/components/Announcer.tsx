import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

type Announce = (message: string) => void;

const AnnounceContext = createContext<Announce | null>(null);

/**
 * One polite live region for the whole app. It is mounted once and never removed, so screen
 * readers reliably read every message written to it ("Appointment booked", "This slot was
 * just taken…").
 */
export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const announce = useCallback((nextMessage: string) => {
    // Empty the region first, so the same message twice in a row is still read out again.
    setMessage('');
    clearTimeout(pendingTimer.current);
    pendingTimer.current = setTimeout(() => setMessage(nextMessage), 50);
  }, []);

  useEffect(() => () => clearTimeout(pendingTimer.current), []);

  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {message}
      </div>
    </AnnounceContext.Provider>
  );
}

export function useAnnounce(): Announce {
  const announce = useContext(AnnounceContext);

  if (!announce) throw new Error('useAnnounce must be used inside <AnnouncerProvider>.');

  return announce;
}
