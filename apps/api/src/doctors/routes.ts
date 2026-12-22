import { DoctorsResponse } from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { bearerAuth, problemResponses } from '../http/schemas';
import { listDoctors } from './service';

export const doctorRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/doctors',
    {
      onRequest: [app.authenticate],
      schema: {
        tags: ['doctors'],
        summary: 'Doctors and specialties (for filters)',
        security: bearerAuth,
        response: { 200: DoctorsResponse, ...problemResponses },
      },
    },
    async () => {
      const { doctors, specialties } = await listDoctors(app.db);

      return { clinicTimeZone: app.config.clinicTimeZone, doctors, specialties };
    },
  );
};
