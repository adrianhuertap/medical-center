import { expect, test } from '../fixtures';
import { filterSlots, futureDate } from '../helpers';

test('E5: the API fails or is slow during a booking; the user can retry and no duplicate results', async ({
  page,
  loginAs,
  api,
}) => {
  const date = futureDate(1);

  // The first booking request is slow, reaches the server and books the slot, but its
  // response never arrives: the browser cannot know whether the booking happened.
  let isFirstBookingRequest = true;
  await page.route('**/api/appointments', async (route) => {
    if (route.request().method() !== 'POST' || !isFirstBookingRequest) return route.continue();

    isFirstBookingRequest = false;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fetch();
    await route.abort('failed');
  });

  await loginAs(page, 'patient1@clinic.test');
  await filterSlots(page, 'Cardiology', date);
  await page
    .getByRole('button', { name: 'Book 11:00–12:00 with Dr. Maria Torres, Cardiology' })
    .click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await expect(page.getByRole('button', { name: /Booking…/ })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText("We couldn't confirm your booking");

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/Booked 11:00/)).toBeAttached();

  const myConfirmedWithDrTorres = (await api.appointmentsFor('patient1@clinic.test')).filter(
    (appointment) =>
      appointment.slot.localDate === date &&
      appointment.status === 'confirmed' &&
      appointment.slot.doctor.fullName === 'Dr. Maria Torres',
  );
  expect(myConfirmedWithDrTorres).toHaveLength(1);
});
