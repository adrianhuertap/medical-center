import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import type {
  AdminAppointmentDto,
  AdminAppointmentsQuery,
  AdminAppointmentsResponse,
  AppointmentDto,
  AvailableSlotsQuery,
  AvailableSlotsResponse,
  LoginResponse,
  MyAppointmentsResponse,
  SlotDto,
} from '@mc/shared';
import { DEMO_PASSWORD, E2E_API_URL, E2E_DATABASE_URL } from './helpers';

const repositoryRoot = path.resolve(import.meta.dirname, '..');

// Availability is a patient-only endpoint; this account books nothing in any test, so its
// token is a neutral way to read open slots.
const AVAILABILITY_READER_EMAIL = 'patient4@clinic.test';

/**
 * Talks to the E2E API directly, to arrange data or check results without the UI. The list
 * methods return the list itself (not the response envelope with the clinic time zone).
 */
export interface ApiHelper {
  token(email: string): Promise<string>;
  book(email: string, slotId: string): Promise<AppointmentDto>;
  available(query: AvailableSlotsQuery): Promise<SlotDto[]>;
  appointmentsFor(email: string): Promise<AppointmentDto[]>;
  adminAppointments(query: AdminAppointmentsQuery): Promise<AdminAppointmentDto[]>;
}

interface Fixtures {
  resetDatabase: void;
  loginAs(page: Page, email: string): Promise<void>;
  api: ApiHelper;
}

function resetDatabase() {
  execSync('npm run db:reset -w @mc/api', {
    cwd: repositoryRoot,
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
    stdio: 'pipe',
  });
}

async function logInThroughTheForm(page: Page, email: string) {
  await page.goto('/login');

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page).not.toHaveURL(/\/login$/);
}

async function readJson<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  if (!response.ok()) {
    throw new Error(`${response.url()} answered ${response.status()}: ${await response.text()}`);
  }

  return (await response.json()) as T;
}

function createApiHelper(request: APIRequestContext): ApiHelper {
  async function token(email: string) {
    const response = await request.post('/api/auth/login', {
      data: { email, password: DEMO_PASSWORD },
    });

    return (await readJson<LoginResponse>(response)).token;
  }

  async function authorizedGet<T>(email: string, url: string, params: object) {
    const headers = { Authorization: `Bearer ${await token(email)}` };
    const response = await request.get(url, { headers, params: { ...params } });

    return readJson<T>(response);
  }

  return {
    token,

    async book(email, slotId) {
      const headers = {
        Authorization: `Bearer ${await token(email)}`,
        'Idempotency-Key': randomUUID(),
      };
      const response = await request.post('/api/appointments', { headers, data: { slotId } });

      return readJson<AppointmentDto>(response);
    },

    async available(query) {
      const response = await authorizedGet<AvailableSlotsResponse>(
        AVAILABILITY_READER_EMAIL,
        '/api/slots/available',
        query,
      );

      return response.slots;
    },

    async appointmentsFor(email) {
      const response = await authorizedGet<MyAppointmentsResponse>(
        email,
        '/api/me/appointments',
        {},
      );

      return response.appointments;
    },

    async adminAppointments(query) {
      const response = await authorizedGet<AdminAppointmentsResponse>(
        'admin@clinic.test',
        '/api/admin/appointments',
        query,
      );

      return response.appointments;
    },
  };
}

export const test = base.extend<Fixtures>({
  // Runs before every test: each one starts from the same freshly seeded data.
  resetDatabase: [
    async ({}, use) => {
      resetDatabase();
      await use();
    },
    { auto: true },
  ],

  loginAs: async ({}, use) => {
    await use(logInThroughTheForm);
  },

  api: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: E2E_API_URL });

    await use(createApiHelper(request));

    await request.dispose();
  },
});

export { expect };
