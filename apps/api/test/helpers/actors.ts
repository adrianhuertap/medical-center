import type { Actor } from '../../src/actor';
import type { UserRow } from '../../src/db/schema';

/** The actor a route would build from this user's verified token. */
export function actorOf(user: UserRow): Actor {
  return { userId: user.id, role: user.role, patientId: user.patientId };
}
