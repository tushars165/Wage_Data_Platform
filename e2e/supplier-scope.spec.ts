import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}
const logout = async (page: Page) => { await page.getByRole('button', { name: /sign out/i }).click(); await page.waitForURL(/\/login/); };

test('a Supplier Admin can start reports for facilities added later; a Supplier User keeps an explicit list', async ({ page }) => {
  // admin assigns two more Northstar facilities (not on anyone's explicit list) to the open 2026 cycle
  await login(page, 'Alex Chen');
  await page.goto('/admin/reporting-cycles');
  await page.getByRole('button', { name: /assign facilities/i }).click();
  await page.getByRole('dialog').locator('select').selectOption({ label: '2026 Annual Wage Review' });
  for (const name of ['Lisbon Finishing House', 'Aveiro Textile Works']) await page.getByRole('dialog').locator('label', { hasText: name }).locator('input').check();
  await page.getByRole('dialog').locator('.admin-primary-button').last().click();
  await logout(page);

  // Supplier Admin (Lin Wei) sees all four facilities and can start the new ones
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new');
  const names = await page.locator('.cycle-pick-card strong').allTextContents();
  expect(names).toEqual(expect.arrayContaining(['Porto Main Factory', 'Braga Knitting Mill', 'Lisbon Finishing House', 'Aveiro Textile Works']));
  await page.locator('.cycle-pick-card', { hasText: 'Lisbon Finishing House' }).click();
  await expect(page).toHaveURL(/assignmentId=assign-\d+/);
  await expect(page.locator('.wizard-context')).toContainText('Lisbon Finishing House');
  await logout(page);

  // Supplier User (Ana Costa) is limited to her explicit facility list
  await login(page, 'Ana Costa');
  await page.goto('/supplier/reports/new');
  const anaNames = await page.locator('.cycle-pick-card strong').allTextContents();
  expect(anaNames).toEqual(['Porto Main Factory']);
});
