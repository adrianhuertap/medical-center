import type { UserDto } from '@mc/shared';

/** What the browser keeps between page loads: the login token and who it belongs to. */
export type Session = { token: string; user: UserDto };

// sessionStorage (not localStorage): the session ends when the tab closes, and other tabs
// never share it.
const SESSION_STORAGE_KEY = 'mc.session';

export function getSession(): Session | null {
  const storedSession = sessionStorage.getItem(SESSION_STORAGE_KEY);

  if (!storedSession) return null;

  try {
    return JSON.parse(storedSession) as Session;
  } catch {
    return null;
  }
}

export function setSession(session: Session): void {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}
