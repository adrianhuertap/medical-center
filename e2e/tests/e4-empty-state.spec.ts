import { expect, test } from '../fixtures';
import { futureDate } from '../helpers';

test('E4: a filter that matches no slots shows a clear empty state', async ({ page, loginAs }) => {
  await loginAs(page, 'patient1@clinic.test');

  await page.getByLabel('Specialty').selectOption('Dermatology');
  await page.getByLabel('Doctor').selectOption({ label: 'Dr. Ana López' });
  // A Tuesday: not one of Dr. López's working days.
  await page.getByLabel('Date').fill(futureDate(2));

  await expect(page.getByText('No available slots match these filters.')).toBeVisible();
});
