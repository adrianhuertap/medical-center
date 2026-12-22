import type { ErrorCode } from '@mc/shared';

/**
 * An expected, user-facing failure (a business rule said no). The HTTP layer turns it into a
 * problem-details response with this status and code; anything else becomes a 500.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly extensions?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
