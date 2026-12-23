import { expect, test } from '../fixtures';
import { futureDate, slotLabels } from '../helpers';

test('E2: a patient cancels a confirmed appointment; it moves to Cancelled and the slot is available again', async ({
  page,
  loginAs,
  api,
}) => {
  const date = futureDate(1);
  const slot = (await api.available({ specialty: 'Cardiology', date }))[0]!;
  await api.book('patient1@clinic.test', slot.id);

  // The seed gives every patient other appointments (some with the same doctor), so the
  // checks below look for this appointment by doctor, day and time.
  const { date: dateLabel, time } = slotLabels(slot);
  const doctor = slot.doctor.fullName;
  const cancelButtonName = `Cancel appointment with ${doctor} on ${dateLabel} at ${time}`;

  await loginAs(page, 'patient1@clinic.test');
  await page.getByRole('link', { name: 'My appointments' }).click();

  const upcoming = page.getByRole('region', { name: 'Upcoming' });
  const cancelled = page.getByRole('region', { name: 'Cancelled' });

  await upcoming.getByRole('button', { name: cancelButtonName }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();

  await expect(
    cancelled.getByRole('listitem').filter({ hasText: doctor }).filter({ hasText: dateLabel }),
  ).toContainText('Cancelled by you');
  await expect(upcoming.getByRole('button', { name: cancelButtonName })).toHaveCount(0);

  expect((await api.available({ specialty: 'Cardiology', date })).map((open) => open.id)).toContain(
    slot.id,
  );
});
