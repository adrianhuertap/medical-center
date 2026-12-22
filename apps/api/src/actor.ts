import { AppError } from './errors';

/**
 * Who is making the request, taken from the verified login token. Services receive it
 * explicitly and enforce authorization themselves, so a rule cannot be bypassed by calling a
 * service from a route that forgot a check.
 */
export interface Actor {
  userId: string;
  role: 'patient' | 'admin';
  patientId: string | null;
}

export function assertPatient(
  actor: Actor,
): asserts actor is Actor & { role: 'patient'; patientId: string } {
  if (actor.role !== 'patient' || actor.patientId === null) {
    throw new AppError(403, 'FORBIDDEN', 'Only patients can do this.');
  }
}

export function assertAdmin(actor: Actor): void {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only clinic administrators can do this.');
  }
}
