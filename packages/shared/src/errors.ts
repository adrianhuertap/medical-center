/**
 * Stable, machine-readable error codes. The API returns one in every problem response (`code`)
 * and the UI switches on it, so renaming one is a breaking change.
 */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'FORBIDDEN',
  'NOT_FOUND',
  'SLOT_NOT_FOUND',
  'APPOINTMENT_NOT_FOUND',
  'DOCTOR_NOT_FOUND',
  'SLOT_TAKEN',
  'SLOT_UNAVAILABLE',
  'SLOT_IN_PAST',
  'IDEMPOTENCY_KEY_REUSED',
  'ALREADY_CANCELLED',
  'APPOINTMENT_IN_PAST',
  'DATE_IN_PAST',
  'NOT_A_WORKING_DAY',
  'DAY_OFF_EXISTS',
  'DAY_OFF_IMPACT_CHANGED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
