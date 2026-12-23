import { expect, test } from '../fixtures';
import { futureDate } from '../helpers';

test('E1: a patient filters by specialty and date, books a slot, and sees it in My appointments', async ({
  page,
  loginAs,
}) => {
  const date = futureDate(1);
  await loginAs(page, 'patient1@clinic.test');

  await page.getByLabel('Specialty').selectOption('Cardiology');
  await page.getByLabel('Date').fill(date);

  const slot = page.getByRole('button', {
    name: 'Book 09:00–10:00 with Dr. Maria Torres, Cardiology',
  });
  await slot.click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await expect(page.getByText(/Booked 09:00/)).toBeAttached();
  await expect(slot).toHaveCount(0);

  await page.getByRole('link', { name: 'My appointments' }).click();
  await expect(page.getByRole('region', { name: 'Upcoming' })).toContainText('Dr. Maria Torres');
});
