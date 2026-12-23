import {
  DayOffPreviewQuery,
  DayOffPreviewResponse,
  MarkDayOffRequest,
  MarkDayOffResponse,
} from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { bearerAuth, IdParams, problemResponses } from '../http/schemas';
import { markDayOff, previewDayOff } from './service';

/** Admin routes: registered inside the admin-only scope under /admin (see http/app.ts). */
export const dayOffRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/doctors/:id/days-off/preview',
    {
      schema: {
        tags: ['admin'],
        summary: 'Which appointments a day off would cancel',
        security: bearerAuth,
        params: IdParams,
        querystring: DayOffPreviewQuery,
        response: { 200: DayOffPreviewResponse, ...problemResponses },
      },
    },
    async (request) =>
      previewDayOff(
        app.db,
        request.actor,
        { doctorId: request.params.id, date: request.query.date },
        app.clock(),
        app.config.clinicTimeZone,
      ),
  );

  app.post(
    '/doctors/:id/days-off',
    {
      schema: {
        tags: ['admin'],
        summary: 'Mark a day off and cancel the affected appointments',
        description:
          'Send the appointment ids from the preview as `expectedAppointmentIds`. If anything ' +
          'was booked since, nothing changes and the answer is 409 DAY_OFF_IMPACT_CHANGED ' +
          'with the current `affected` list.',
        security: bearerAuth,
        params: IdParams,
        body: MarkDayOffRequest,
        response: { 201: MarkDayOffResponse, ...problemResponses },
      },
    },
    async (request, reply) => {
      const result = await markDayOff(
        app.db,
        request.actor,
        { doctorId: request.params.id, ...request.body },
        app.clock(),
        app.config.clinicTimeZone,
      );

      return reply.code(201).send(result);
    },
  );
};
