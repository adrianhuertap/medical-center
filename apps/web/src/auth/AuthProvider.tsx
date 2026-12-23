import type { LoginResponse, UserDto } from '@mc/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch, SESSION_EXPIRED_EVENT } from '../api/client';
import { clearSession, getSession, setSession } from './session';

export const SESSION_EXPIRED_NOTICE = 'Your session has expired. Please log in again.';

// Logging in may wake the API from sleep on the free hosting tier, which can take far
// longer than the usual 10-second limit.
const LOGIN_TIMEOUT_MS = 60_000;

interface AuthState {
  user: UserDto | null;
  signedOutNotice: string | null;
}

interface AuthContextValue extends AuthState {
  login(email: string, password: string): Promise<UserDto>;
  logout(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Holds who is logged in. Signing out (by choice or because the session expired) only
 * changes this state: the role guard on the open page then redirects to the login page,
 * passing `signedOutNotice` along. Keeping that the only redirect means no second
 * navigation can race it and drop the notice.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>(() => ({
    user: getSession()?.user ?? null,
    signedOutNotice: null,
  }));
  const queryClient = useQueryClient();

  useEffect(() => {
    function handleSessionExpired() {
      queryClient.clear();
      setAuthState({ user: null, signedOutNotice: SESSION_EXPIRED_NOTICE });
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);

    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [queryClient]);

  const login = useCallback(async (email: string, password: string) => {
    const response = await apiFetch<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      timeoutMs: LOGIN_TIMEOUT_MS,
    });

    setSession({ token: response.token, user: response.user });
    setAuthState({ user: response.user, signedOutNotice: null });

    return response.user;
  }, []);

  const logout = useCallback(() => {
    clearSession();
    // The next person to log in on this tab must not see the previous user's data.
    queryClient.clear();
    setAuthState({ user: null, signedOutNotice: null });
  }, [queryClient]);

  const value = useMemo(() => ({ ...authState, login, logout }), [authState, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);

  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>.');

  return auth;
}
