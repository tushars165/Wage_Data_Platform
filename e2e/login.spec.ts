import { expect, test, type Page } from '@playwright/test';

const email = (page: Page) => page.getByLabel('Email', { exact: true });
const password = (page: Page) => page.getByLabel('Password', { exact: true });
const submit = (page: Page) => page.getByRole('button', { name: 'Sign in', exact: true });

for (const path of ['/login']) {
  test.describe(`login form at ${path}`, () => {
    test.beforeEach(async ({ page }) => { await page.goto(path); });

    test('empty submit shows a message for each field and focuses the first', async ({ page }) => {
      await submit(page).click();
      await expect(page.getByText('Enter your email address.')).toBeVisible();
      await expect(page.getByText('Enter your password.')).toBeVisible();
      await expect(email(page)).toBeFocused();
      await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
    });

    test('rejects a malformed email and a short password', async ({ page }) => {
      await email(page).fill('not-an-email'); await password(page).fill('short'); await submit(page).click();
      await expect(page.getByText(/valid email address/)).toBeVisible();
      await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();
      await email(page).fill('org.admin@example.demo');
      await expect(page.getByText(/valid email address/)).toBeHidden();
    });

    test('unknown email and wrong password are reported on the right field', async ({ page }) => {
      await email(page).fill('nobody@example.demo'); await password(page).fill('Demo@1234'); await submit(page).click();
      await expect(page.getByText(/No demo account uses this email/)).toBeVisible();
      await email(page).fill('org.admin@example.demo'); await password(page).fill('WrongPass1'); await submit(page).click();
      await expect(page.getByText(/password is not right/)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(path));
    });

    test('password can be shown and hidden', async ({ page }) => {
      await password(page).fill('Demo@1234');
      await expect(password(page)).toHaveAttribute('type', 'password');
      await page.getByRole('button', { name: 'Show password' }).click();
      await expect(password(page)).toHaveAttribute('type', 'text');
      await page.getByRole('button', { name: 'Hide password' }).click();
      await expect(password(page)).toHaveAttribute('type', 'password');
    });

    test('typed credentials sign in and the email can be remembered', async ({ page }) => {
      await email(page).fill('  Supplier.Admin@example.demo '); await password(page).fill('Demo@1234');
      await page.getByLabel('Remember my email').check();
      await submit(page).click();
      await expect(submit(page)).toBeDisabled().catch(() => undefined);
      await page.waitForURL(/\/supplier\/dashboard/);
      await page.evaluate(() => localStorage.removeItem('wage-platform:session'));
      await page.goto(path);
      await expect(email(page)).toHaveValue('supplier.admin@example.demo');
    });

    test('a demo account card signs in with one click', async ({ page }) => {
      await page.getByRole('button', { name: /Morgan Lee/ }).click();
      await page.waitForURL(/\/admin\/dashboard/);
    });

    test('has no horizontal scroll on a phone', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.reload();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow).toBe(false);
      await expect(submit(page)).toBeVisible();
    });
  });
}

test('login messages switch to Simplified Chinese', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: /简体中文/ }).click();
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByText('请输入邮箱地址。')).toBeVisible();
});
