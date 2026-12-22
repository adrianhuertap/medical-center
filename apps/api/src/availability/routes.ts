import { AvailableSlotsQuery, AvailableSlotsResponse } from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { bearerAuth, problemResponses } from '../http/schemas';
import { listAvailableSlots } from './service';

/** Patient routes: registered inside the patient-only scope (see http/app.ts). */
export const availabilityRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/slots/available',
    {
      schema: {
        tags: ['slots'],
        summary: 'Bookable slots, filtered by specialty, doctor and/or date',
        security: bearerAuth,
        querystring: AvailableSlotsQuery,
        response: { 200: AvailableSlotsResponse, ...problemResponses },
      },
    },
    async (request) => {
      const slots = await listAvailableSlots(app.db, request.query, app.clock());

      return { clinicTimeZone: app.config.clinicTimeZone, slots };
    },
  );
};
