import type { Role } from '@mc/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Location } from 'react-router';
import { ApiError, apiFetch, NetworkError, TimeoutError } from '../api/client';
import { useSlowIndicator } from '../components/useSlowIndicator';
import { useAuth } from './AuthProvider';
import { homeFor } from './RequireRole';
import styles from './LoginPage.module.css';

interface LoginLocationState {
  notice?: string;
  from?: Location;
}

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'INVALID_CREDENTIALS') {
    return 'Email or password is incorrect.';
  }

  if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
    return 'Too many login attempts. Wait a minute, then try again.';
  }

  if (error instanceof TimeoutError) return 'The server took too long to answer. Try again.';

  if (error instanceof NetworkError) {
    return "The server can't be reached. Check your connection, then try again.";
  }

  return 'Logging in failed because of a problem on the server. Try again in a moment.';
}

function belongsToRole(pathname: string, role: Role): boolean {
  const isAdminPath = pathname.startsWith('/admin');

  return role === 'admin' ? isAdminPath : !isAdminPath;
}

// Back to the page that sent the user here, when it is one their role can open.
function destinationAfterLogin(from: Location | undefined, role: Role): string {
  if (from && belongsToRole(from.pathname, role)) return `${from.pathname}${from.search}`;

  return homeFor(role);
}

export function LoginPage() {
  const { user, login } = useAuth();
  const location = useLocation();
  const locationState = (location.state ?? {}) as LoginLocationState;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const loginMutation = useMutation({ mutationFn: () => login(email, password) });
  const showWakingUp = useSlowIndicator(loginMutation.isPending);

  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  // Wake the API as soon as the page opens: on the free hosting tier it sleeps when idle,
  // and starting it now overlaps that wait with the time spent typing.
  useEffect(() => {
    apiFetch('/api/health', { timeoutMs: 60_000 }).catch(() => undefined);
  }, []);

  if (user) {
    return <Navigate to={destinationAfterLogin(locationState.from, user.role)} replace />;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    loginMutation.mutate();
  }

  const errorDescription = loginMutation.isError ? errorId : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <header>
          <p className={styles.wordmark}>Medical Center</p>
        </header>

        <main className={styles.panel}>
          <h1 className={styles.title}>Log in</h1>
          <p className={styles.lead}>
            Book a visit, or check and cancel the appointments you already have.
          </p>

          {locationState.notice && (
            <p role="status" className="notice">
              {locationState.notice}
            </p>
          )}

          <form className={styles.form} onSubmit={handleSubmit} aria-busy={loginMutation.isPending}>
            <div className="field">
              <label htmlFor={emailId}>Email</label>
              <input
                id={emailId}
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-describedby={errorDescription}
              />
            </div>

            <div className="field">
              <label htmlFor={passwordId}>Password</label>
              <input
                id={passwordId}
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-describedby={errorDescription}
              />
            </div>

            {loginMutation.isError && (
              <p id={errorId} role="alert" className="error-message">
                {loginErrorMessage(loginMutation.error)}
              </p>
            )}

            <div className={styles.actions}>
              <button type="submit" className="button-primary" disabled={loginMutation.isPending}>
                Log in
              </button>
              <p role="status" className={styles.wakingUp}>
                {showWakingUp ? 'Waking up the server…' : ''}
              </p>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
