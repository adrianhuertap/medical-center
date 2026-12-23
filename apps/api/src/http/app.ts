import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type FastifyPluginAsyncZod,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminAppointmentRoutes, patientAppointmentRoutes } from '../appointments/routes';
import { registerAuthentication, requireRole } from '../auth/plugin';
import { authRoutes } from '../auth/routes';
import { availabilityRoutes } from '../availability/routes';
import type { Config } from '../config';
import { dayOffRoutes } from '../days-off/routes';
import type { Db } from '../db/client';
import { doctorRoutes } from '../doctors/routes';
import { slotGenerationRoutes } from '../schedule/routes';
import { registerProblemHandler } from './problem';

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
    /** The current time. Injected so services never read the system clock themselves. */
    clock: () => Date;
  }
}

export interface AppDependencies {
  db: Db;
  config: Config;
  clock?: () => Date;
}

/**
 * Every route lives under /api. Patient and admin routes are registered inside scopes whose
 * hooks authenticate and check the role first, so a route added to a scope cannot forget the
 * check. Services check authorization again (defense in depth).
 */
const apiRoutes: FastifyPluginAsyncZod = async (api) => {
  api.get(
    '/health',
    {
      schema: {
        tags: ['health'],
        summary: 'Liveness check',
        response: { 200: z.object({ ok: z.literal(true) }) },
      },
    },
    async () => ({ ok: true as const }),
  );

  await api.register(authRoutes);
  await api.register(doctorRoutes);

  await api.register(async (patientScope) => {
    patientScope.addHook('onRequest', patientScope.authenticate);
    patientScope.addHook('onRequest', requireRole('patient'));

    await patientScope.register(availabilityRoutes);
    await patientScope.register(patientAppointmentRoutes);
  });

  await api.register(
    async (adminScope) => {
      adminScope.addHook('onRequest', adminScope.authenticate);
      adminScope.addHook('onRequest', requireRole('admin'));

      await adminScope.register(adminAppointmentRoutes);
      await adminScope.register(dayOffRoutes);
      await adminScope.register(slotGenerationRoutes);
    },
    { prefix: '/admin' },
  );
};

export async function buildApp({
  db,
  config,
  clock = () => new Date(),
}: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.logLevel, redact: ['req.headers.authorization'] },
    // Behind the host's proxies (Render), the client address comes from X-Forwarded-For, read
    // only as far back as those proxies (hop 0 is the one that connected to us): rate limits
    // then apply per real client, whatever the client wrote into the header itself.
    trustProxy: (_address, hop) => hop < config.trustProxyHops,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('db', db);
  app.decorate('config', config);
  app.decorate('clock', clock);
  registerProblemHandler(app);
  registerAuthentication(app);

  await app.register(helmet);
  await app.register(cors, {
    origin: config.corsOrigins,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    exposedHeaders: ['Idempotent-Replayed'],
  });
  await app.register(rateLimit, { global: false });
  await app.register(jwt, {
    secret: config.jwtSecret,
    sign: { algorithm: 'HS256', expiresIn: '8h' },
  });
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Medical Center API',
        version: '1.0.0',
        description:
          'Clinic appointment booking. Errors are RFC 9457 problem details with a stable `code`.',
      },
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs', staticCSP: true });

  await app.register(apiRoutes, { prefix: '/api' });

  return app;
}
