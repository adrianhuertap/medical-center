import { expect, test } from '../fixtures';

test('E6: a patient trying to open the admin area is redirected', async ({ page, loginAs }) => {
  await loginAs(page, 'patient1@clinic.test');

  await page.goto('/admin/appointments');

  await expect(page).toHaveURL(/\/slots$/);
  await expect(page.getByText("You don't have access to that page.")).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Appointments' })).toHaveCount(0);
});
