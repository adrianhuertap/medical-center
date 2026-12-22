import type { Role, UserDto } from '@mc/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Actor } from '../actor';
import { AppError } from '../errors';

/** What the login token carries: enough to authorize a request without a database lookup. */
interface TokenClaims {
  sub: string;
  role: Role;
  patientId: string | null;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: TokenClaims;
    user: TokenClaims;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    /** onRequest hook: verifies the Bearer token and sets `request.actor`, or answers 401. */
    authenticate: (request: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    actor: Actor;
  }
}

export function registerAuthentication(app: FastifyInstance): void {
  // Declared up front (Fastify's recommendation for request properties); `authenticate` sets it
  // before any protected handler reads it, so handlers can treat it as always present.
  app.decorateRequest('actor', null as unknown as Actor);

  app.decorate('authenticate', async (request: FastifyRequest) => {
    const claims = await request.jwtVerify<TokenClaims>();

    request.actor = { userId: claims.sub, role: claims.role, patientId: claims.patientId };
  });
}

/** onRequest hook that lets only the given role through (403 otherwise). Runs after authenticate. */
export function requireRole(role: Role) {
  return async (request: FastifyRequest) => {
    if (request.actor.role !== role) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this resource.');
    }
  };
}

export function signToken(app: FastifyInstance, user: UserDto): string {
  return app.jwt.sign({ sub: user.id, role: user.role, patientId: user.patientId });
}
