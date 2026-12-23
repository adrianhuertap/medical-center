import type { Role } from '@mc/shared';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthProvider';

export const ACCESS_DENIED_NOTICE = "You don't have access to that page.";

/** Where each role lands after logging in. */
export function homeFor(role: Role): string {
  return role === 'admin' ? '/admin/appointments' : '/slots';
}

/**
 * Renders its children only for a logged-in user with the given role. Everyone else is
 * redirected before the children render, so a lazily loaded child (the admin area) is never
 * even downloaded for them. The server enforces the same rule on every request.
 */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user, signedOutNotice } = useAuth();
  const location = useLocation();

  // Also the redirect after logging out or an expired session; `from` brings the user back
  // to this page once they log in again.
  if (!user) {
    const notice = signedOutNotice ?? undefined;

    return <Navigate to="/login" replace state={{ from: location, notice }} />;
  }

  if (user.role !== role) {
    return <Navigate to={homeFor(user.role)} replace state={{ notice: ACCESS_DENIED_NOTICE }} />;
  }

  return children;
}
