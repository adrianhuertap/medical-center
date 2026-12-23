import { GenerateWeekRequest, GenerateWeekResponse } from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { bearerAuth, problemResponses } from '../http/schemas';
import { generateWeek } from './slot-window';

/** Admin routes: registered inside the admin-only scope under /admin (see http/app.ts). */
export const slotGenerationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/slots/generate',
    {
      schema: {
        tags: ['admin'],
        summary: 'Generate the slots of a given week (safe to repeat)',
        security: bearerAuth,
        body: GenerateWeekRequest,
        response: { 200: GenerateWeekResponse, ...problemResponses },
      },
    },
    async (request) => {
      const { weekStart } = request.body;

      const created = await generateWeek(app.db, weekStart, app.config.clinicTimeZone);

      return { weekStart, created };
    },
  );
};
