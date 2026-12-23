import { LoginRequest, LoginResponse, UserDto } from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AppError } from '../errors';
import { bearerAuth, problemResponses } from '../http/schemas';
import { findUserDto, verifyCredentials } from './service';
import { signToken } from './plugin';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/auth/login',
    {
      // Slows down password guessing: a few attempts per minute per client (10 by default).
      config: { rateLimit: { max: app.config.loginAttemptsPerMinute, timeWindow: '1 minute' } },
      schema: {
        tags: ['auth'],
        summary: 'Log in with email and password',
        body: LoginRequest,
        response: { 200: LoginResponse, ...problemResponses },
      },
    },
    async (request) => {
      const user = await verifyCredentials(app.db, request.body.email, request.body.password);

      if (!user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
      }

      return { token: signToken(app, user), user };
    },
  );

  app.get(
    '/auth/me',
    {
      onRequest: [app.authenticate],
      schema: {
        tags: ['auth'],
        summary: 'The logged-in user',
        security: bearerAuth,
        response: { 200: UserDto, ...problemResponses },
      },
    },
    async (request) => {
      const user = await findUserDto(app.db, request.actor.userId);

      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');

      return user;
    },
  );
};
