import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 800 } });

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}

test('navigation drawer opens from the menu button, navigates and closes', async ({ page }) => {
  await login(page, 'Alex Chen');
  const sidebar = page.locator('.sidebar');
  await expect(sidebar).not.toBeInViewport();
  await page.getByRole('button', { name: /open menu/i }).click();
  await expect(sidebar).toBeInViewport();
  await sidebar.getByRole('link', { name: /suppliers/i }).click();
  await expect(page).toHaveURL(/\/admin\/suppliers/);
  await expect(sidebar).not.toBeInViewport();
});

test('tables become stacked labelled cards on a phone with no sideways scroll', async ({ page }) => {
  await login(page, 'Morgan Lee');
  await page.goto('/admin/users');
  await expect(page.locator('.admin-table tbody tr').first()).toBeVisible();
  const cell = page.locator('.admin-table tbody td').nth(1);
  await expect(cell).toHaveAttribute('data-label', /email/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
  expect(await page.locator('.admin-table thead').evaluate((el) => el.getBoundingClientRect().height <= 1)).toBeTruthy();
});

test('dashboards fit a phone and the activity timeline renders', async ({ page }) => {
  await login(page, 'Lin Wei');
  await expect(page.locator('.activity-timeline li').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
  await page.getByRole('button', { name: /sign out|open menu/i }).first().isVisible();
});
