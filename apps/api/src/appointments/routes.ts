import {
  AdminAppointmentsQuery,
  AdminAppointmentsResponse,
  AppointmentDto,
  BookRequest,
  IdempotencyHeaders,
  MyAppointmentsResponse,
} from '@mc/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { bearerAuth, IdParams, problemResponses } from '../http/schemas';
import { bookSlot } from './booking';
import { cancelAppointment } from './cancellation';
import { getMyAppointment, listAllAppointments, listMyAppointments } from './queries';

/** Patient routes: registered inside the patient-only scope (see http/app.ts). */
export const patientAppointmentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/appointments',
    {
      schema: {
        tags: ['appointments'],
        summary: 'Book a slot (201), or replay an earlier identical request (200)',
        description:
          'Send a new Idempotency-Key (UUID) per booking attempt and reuse it on retries. A ' +
          'repeat answers 200 with the original appointment and `Idempotent-Replayed: true`.',
        security: bearerAuth,
        headers: IdempotencyHeaders,
        body: BookRequest,
        response: { 200: AppointmentDto, 201: AppointmentDto, ...problemResponses },
      },
    },
    async (request, reply) => {
      const { appointment, replayed } = await bookSlot(
        app.db,
        request.actor,
        { slotId: request.body.slotId, idempotencyKey: request.headers['idempotency-key'] },
        app.clock(),
      );

      if (replayed) reply.header('Idempotent-Replayed', 'true');

      return reply.code(replayed ? 200 : 201).send(appointment);
    },
  );

  app.get(
    '/me/appointments',
    {
      schema: {
        tags: ['appointments'],
        summary: 'My appointments (all statuses), soonest first',
        security: bearerAuth,
        response: { 200: MyAppointmentsResponse, ...problemResponses },
      },
    },
    async (request) => {
      const appointments = await listMyAppointments(app.db, request.actor);

      return { clinicTimeZone: app.config.clinicTimeZone, appointments };
    },
  );

  app.get(
    '/appointments/:id',
    {
      schema: {
        tags: ['appointments'],
        summary: "One of my appointments (another patient's answers 404)",
        security: bearerAuth,
        params: IdParams,
        response: { 200: AppointmentDto, ...problemResponses },
      },
    },
    async (request) => getMyAppointment(app.db, request.actor, request.params.id),
  );

  app.post(
    '/appointments/:id/cancel',
    {
      schema: {
        tags: ['appointments'],
        summary: 'Cancel one of my upcoming appointments',
        security: bearerAuth,
        params: IdParams,
        response: { 200: AppointmentDto, ...problemResponses },
      },
    },
    async (request) => cancelAppointment(app.db, request.actor, request.params.id, app.clock()),
  );
};

/** Admin routes: registered inside the admin-only scope under /admin (see http/app.ts). */
export const adminAppointmentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/appointments',
    {
      schema: {
        tags: ['admin'],
        summary: 'All appointments, filtered by date, doctor and/or status',
        security: bearerAuth,
        querystring: AdminAppointmentsQuery,
        response: { 200: AdminAppointmentsResponse, ...problemResponses },
      },
    },
    async (request) => {
      const appointments = await listAllAppointments(app.db, request.actor, request.query);

      return { clinicTimeZone: app.config.clinicTimeZone, appointments };
    },
  );
};
