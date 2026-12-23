import { expect, test } from '../fixtures';
import { futureDate } from '../helpers';

test('E7: an admin marks a day off for a doctor with bookings; impact shown first, then policy applied', async ({
  page,
  loginAs,
  api,
}) => {
  // A Wednesday: Dr. Maria Torres works that day, and the seed has no bookings that week.
  const date = futureDate(3);
  const torresSlots = (await api.available({ specialty: 'Cardiology', date })).filter(
    (slot) => slot.doctor.fullName === 'Dr. Maria Torres',
  );
  await api.book('patient1@clinic.test', torresSlots[0]!.id);
  await api.book('patient2@clinic.test', torresSlots[1]!.id);
  const torresId = torresSlots[0]!.doctor.id;

  await loginAs(page, 'admin@clinic.test');
  await page.getByRole('link', { name: 'Doctors' }).click();
  await page.getByRole('button', { name: 'Mark day off for Dr. Maria Torres' }).click();
  await page.getByRole('dialog').getByLabel('Date').fill(date);

  // The impact comes first: who will be cancelled, before anything changes.
  await expect(
    page.getByRole('heading', { name: '2 appointments will be cancelled' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('patient1@clinic.test');
  await expect(page.getByRole('dialog')).toContainText('patient2@clinic.test');

  await page.getByRole('button', { name: 'Mark day off and cancel 2 appointments' }).click();
  await expect(page.getByText('Day off recorded. Contact these patients:')).toBeVisible();

  const thatDay = await api.adminAppointments({ date, doctorId: torresId });
  expect(thatDay.filter((appointment) => appointment.status === 'confirmed')).toHaveLength(0);
  expect(
    thatDay.filter((appointment) => appointment.cancellationReason === 'doctor_day_off'),
  ).toHaveLength(2);
  expect(await api.available({ doctorId: torresId, date })).toHaveLength(0);
});
