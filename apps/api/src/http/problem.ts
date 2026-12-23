import type { ErrorCode } from '@mc/shared';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { AppError } from '../errors';

/** Short, human-readable summary per error code (RFC 9457 `title`). */
const TITLES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Invalid request',
  UNAUTHENTICATED: 'Authentication required',
  INVALID_CREDENTIALS: 'Invalid email or password',
  FORBIDDEN: 'Not allowed',
  NOT_FOUND: 'Not found',
  SLOT_NOT_FOUND: 'Slot not found',
  APPOINTMENT_NOT_FOUND: 'Appointment not found',
  DOCTOR_NOT_FOUND: 'Doctor not found',
  SLOT_TAKEN: 'Slot already booked',
  SLOT_UNAVAILABLE: 'Slot unavailable',
  SLOT_IN_PAST: 'Slot already started',
  IDEMPOTENCY_KEY_REUSED: 'Idempotency key reused',
  ALREADY_CANCELLED: 'Appointment already cancelled',
  APPOINTMENT_IN_PAST: 'Appointment already started',
  DATE_IN_PAST: 'Date in the past',
  NOT_A_WORKING_DAY: 'Not a working day',
  DAY_OFF_EXISTS: 'Day off already recorded',
  DAY_OFF_IMPACT_CHANGED: 'Affected appointments changed',
  RATE_LIMITED: 'Too many requests',
  INTERNAL_ERROR: 'Internal server error',
};

const SESSION_EXPIRED_CODE = 'FST_JWT_AUTHORIZATION_TOKEN_EXPIRED';

export function problemType(code: ErrorCode): string {
  return `/problems/${code.toLowerCase().replaceAll('_', '-')}`;
}

function sendProblem(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: ErrorCode,
  detail: string,
  extensions: Record<string, unknown> = {},
) {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      ...extensions,
      type: problemType(code),
      title: TITLES[code],
      status,
      code,
      detail,
      requestId: request.id,
    });
}

/** "querystring.date" from the request part and the JSON pointer of the failing field. */
function fieldPath(requestPart: string | undefined, instancePath: string): string {
  return [requestPart, ...instancePath.split('/')].filter(Boolean).join('.');
}

/**
 * Turns every error into an RFC 9457 problem-details response with a stable `code` the web app
 * switches on. Expected failures keep their status and message; anything unexpected is logged
 * and answered with a generic 500 that reveals no internals.
 */
export function registerProblemHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return sendProblem(request, reply, error.status, error.code, error.message, error.extensions);
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      const errors = error.validation.map((issue) => ({
        path: fieldPath(error.validationContext, issue.instancePath),
        message: issue.message ?? 'Invalid value',
      }));
      return sendProblem(request, reply, 400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
        errors,
      });
    }

    if (error.code?.startsWith('FST_JWT_')) {
      const detail =
        error.code === SESSION_EXPIRED_CODE
          ? 'Your session has expired. Please log in again.'
          : 'Please log in to continue.';
      return sendProblem(request, reply, 401, 'UNAUTHENTICATED', detail);
    }

    if (error.statusCode === 429) {
      return sendProblem(
        request,
        reply,
        429,
        'RATE_LIMITED',
        'Too many attempts. Try again later.',
      );
    }

    // Other client mistakes Fastify detects itself (malformed JSON, wrong content type, …).
    const isClientError =
      error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500;
    if (isClientError && !isResponseSerializationError(error)) {
      return sendProblem(request, reply, 400, 'VALIDATION_ERROR', error.message);
    }

    request.log.error({ err: error }, 'Unhandled error');
    return sendProblem(
      request,
      reply,
      500,
      'INTERNAL_ERROR',
      'Something went wrong on our side. Please try again.',
    );
  });

  app.setNotFoundHandler((request, reply) =>
    sendProblem(request, reply, 404, 'NOT_FOUND', `No route for ${request.method} ${request.url}`),
  );
}
