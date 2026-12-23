import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { filterSlots, futureDate } from '../helpers';

const SLOT_NAME = 'Book 10:00–11:00 with Dr. Maria Torres, Cardiology';

test('E3: two patients book the same slot; one succeeds and the other sees "slot just taken"', async ({
  browser,
  loginAs,
  api,
}) => {
  const date = futureDate(1);
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const firstPatient = await firstContext.newPage();
  const secondPatient = await secondContext.newPage();

  async function openBookingDialog(page: Page, email: string) {
    await loginAs(page, email);
    await filterSlots(page, 'Cardiology', date);
    await page.getByRole('button', { name: SLOT_NAME }).click();
    await expect(page.getByRole('button', { name: 'Confirm booking' })).toBeVisible();
  }

  // Both patients are looking at the same open slot, each in their own confirm dialog.
  await openBookingDialog(firstPatient, 'patient1@clinic.test');
  await openBookingDialog(secondPatient, 'patient2@clinic.test');

  await firstPatient.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(firstPatient.getByText(/Booked 10:00/)).toBeAttached();

  await secondPatient.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(secondPatient.getByRole('alert')).toHaveText(
    'This slot was just taken by another patient. The list has been refreshed.',
  );
  await expect(secondPatient.getByRole('button', { name: SLOT_NAME })).toHaveCount(0);

  const confirmedThatMorning = (await api.adminAppointments({ date })).filter(
    (appointment) =>
      appointment.status === 'confirmed' && appointment.slot.doctor.fullName === 'Dr. Maria Torres',
  );
  expect(confirmedThatMorning).toHaveLength(1);
  expect(confirmedThatMorning[0]!.patient.email).toBe('patient1@clinic.test');

  await firstContext.close();
  await secondContext.close();
});
