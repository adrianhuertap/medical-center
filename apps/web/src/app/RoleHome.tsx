import { Navigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { homeFor } from '../auth/RequireRole';

/** "/" has no page of its own: it sends each user to their role's home, or to log in. */
export function RoleHome() {
  const { user } = useAuth();

  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
}
