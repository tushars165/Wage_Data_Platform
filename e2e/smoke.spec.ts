import { expect, test, type Page } from '@playwright/test';

const accounts = {
  orgAdmin: 'Morgan Lee', orgSupport: 'Jamie Patel', partnerAdmin: 'Alex Chen', supplierAdmin: 'Lin Wei', supplierUser: 'Ana Costa',
};
const adminRoutes = ['dashboard', 'suppliers', 'facilities', 'reporting-cycles', 'users', 'roles', 'reports', 'analytics', 'activity-logs'];
const supplierRoutes = ['dashboard', 'reports', 'assessments', 'history'];

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}
async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}

test('partner admin can open every admin route without errors', async ({ page }) => {
  const errors = trackErrors(page);
  await login(page, accounts.partnerAdmin);
  for (const route of adminRoutes) {
    await page.goto(`/admin/${route}`);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(page.url()).toContain(`/admin/${route}`);
  }
  expect(errors).toEqual([]);
});

test('roles page lists named permissions including manage-users', async ({ page }) => {
  await login(page, accounts.orgAdmin);
  await page.goto('/admin/roles');
  await expect(page.getByText('Manage users and roles')).toBeVisible();
  await expect(page.locator('.permission-row')).toHaveCount(9);
});

test('organization support cannot open users page (redirected)', async ({ page }) => {
  await login(page, accounts.orgSupport);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/admin\/dashboard/);
});

test('organization support can open scoped activity log but not users', async ({ page }) => {
  await login(page, accounts.orgSupport);
  await page.goto('/admin/activity-logs');
  await expect(page).toHaveURL(/\/admin\/activity-logs/);
  await expect(page.locator('h1').first()).toBeVisible();
});

test('supplier user can open supplier routes and is kept out of admin', async ({ page }) => {
  const errors = trackErrors(page);
  await login(page, accounts.supplierUser);
  for (const route of supplierRoutes) {
    await page.goto(`/supplier/${route}`);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/supplier\/dashboard/);
  expect(errors).toEqual([]);
});

test('language switch to Simplified Chinese persists across reload', async ({ page }) => {
  await login(page, accounts.supplierAdmin);
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: /简体中文/ }).click();
  await expect(page.locator('body')).toContainText('仪表板');
  await page.reload();
  await expect(page.locator('body')).toContainText('仪表板');
});
