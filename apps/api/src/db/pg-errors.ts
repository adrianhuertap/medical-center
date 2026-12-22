export interface PgErrorInfo {
  code?: string;
  constraint?: string;
}

const UNIQUE_VIOLATION = '23505';

function asPgError(value: unknown): PgErrorInfo | undefined {
  if (typeof value !== 'object' || value === null || !('code' in value)) return undefined;
  const { code } = value;
  if (typeof code !== 'string') return undefined;
  const constraint = 'constraint' in value ? value.constraint : undefined;
  return { code, constraint: typeof constraint === 'string' ? constraint : undefined };
}

/**
 * Extracts the Postgres error code and constraint name. Drizzle wraps driver errors in its own
 * error type with the original as `cause`, so both levels are checked.
 */
export function pgErrorOf(err: unknown): PgErrorInfo | undefined {
  const cause = typeof err === 'object' && err !== null && 'cause' in err ? err.cause : undefined;
  return asPgError(err) ?? asPgError(cause);
}

/** True for a unique violation, optionally only when it is on the named constraint. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const info = pgErrorOf(err);
  if (info?.code !== UNIQUE_VIOLATION) return false;
  return constraint === undefined || info.constraint === constraint;
}
