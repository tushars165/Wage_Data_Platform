import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const SUP = 'E2E Textiles';
const FAC = 'E2E Main Plant';
const CYCLE = 'E2E 2027 Wage Review';
const USER = 'Eva E2E';

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}
function field(page: Page, label: string) {
  return page.getByRole('dialog').locator('label').filter({ has: page.locator('span', { hasText: new RegExp(`^${label.replace(/[/]/g, '\\/')}$`) }) }).locator('input:not([type=checkbox]), select').first();
}
async function logout(page: Page) { await page.getByRole('button', { name: /sign out/i }).click(); await page.waitForURL(/\/login/); }

test('integrated admin → supplier → admin workflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());

  // 1–4 admin: supplier, facility, cycle, assignment
  await login(page, 'Alex Chen');
  await page.goto('/admin/suppliers');
  await page.getByRole('button', { name: /add supplier/i }).click();
  await field(page, 'Supplier name').fill(SUP);
  await field(page, 'Country').fill('Portugal');
  await page.getByRole('dialog').locator('button[type=submit], .admin-primary-button').last().click();
  await expect(page.getByText(SUP).first()).toBeVisible();

  await page.goto('/admin/facilities');
  await page.getByRole('button', { name: /add facility/i }).click();
  await field(page, 'Facility name').fill(FAC);
  await field(page, 'Supplier').selectOption({ label: SUP });
  await field(page, 'Country').fill('Portugal');
  await field(page, 'Region / state').fill('Porto');
  await page.getByRole('dialog').locator('button[type=submit], .admin-primary-button').last().click();
  await page.getByPlaceholder(/search facilities/i).fill(FAC);
  await expect(page.getByText(FAC).first()).toBeVisible();

  await page.goto('/admin/reporting-cycles');
  await page.getByRole('button', { name: /create cycle/i }).click();
  await field(page, 'Cycle name').fill(CYCLE);
  await field(page, 'Year').fill('2027');
  await field(page, 'Period').fill('Annual');
  await field(page, 'Start date').fill('2027-01-01');
  await field(page, 'Due date').fill('2027-12-31');
  await page.getByRole('dialog').locator('button[type=submit], .admin-primary-button').last().click();
  await expect(page.getByText(CYCLE).first()).toBeVisible();
  await page.getByRole('button', { name: /assign facilities/i }).click();
  await field(page, 'Select a cycle').selectOption({ label: CYCLE });
  await page.locator('.admin-checklist label', { hasText: FAC }).locator('input').check();
  await page.getByRole('button', { name: /^assign|save/i }).last().click();

  // demo supplier user scoped to the new facility
  await page.goto('/admin/users');
  await page.getByRole('button', { name: /add user/i }).click();
  await field(page, 'Full name').fill(USER);
  await field(page, 'Email').fill('eva.e2e@example.demo');
  await field(page, 'Role').selectOption('supplier-user');
  await field(page, 'Supplier').selectOption({ label: SUP });
  await page.locator('.admin-facility-scope label', { hasText: FAC }).locator('input').check();
  await page.getByRole('dialog').locator('button[type=submit], .admin-primary-button').last().click();
  await expect(page.getByText(USER).first()).toBeVisible();
  await logout(page);

  // 5–6 supplier sees the assigned cycle
  await login(page, USER);
  await page.goto('/supplier/dashboard');
  await expect(page.getByRole('heading', { name: /welcome back, eva/i })).toBeVisible();
  await expect(page.getByText(CYCLE).first()).toBeVisible();
  await expect(page.getByText('2025 H2 Wage Review')).toHaveCount(0); // scoped: not another supplier's cycle

  // 7–10 create report, draft, documents, review, submit
  await page.getByRole('link', { name: /start report/i }).first().click();
  await page.waitForURL(/reports\/new/);
  let reloaded = false;
  for (let step = 0; step < 14 && (await page.locator('input[type=file]').count()) === 0; step += 1) {
    for (const input of await page.locator('.wizard-panel input:visible, .wizard-form-panel input:visible').all()) {
      const type = await input.getAttribute('type');
      if (type === 'number' && ['', '0'].includes(await input.inputValue())) await input.fill('20');
      else if ((type === 'text' || !type) && !(await input.inputValue()) && (await input.isEditable())) await input.fill('Production');
    }
    if (step === 1 && !reloaded) {
      reloaded = true;
      await page.getByRole('button', { name: /save draft/i }).click();
      await expect(page.getByText(/draft saved/i).first()).toBeVisible();
      await page.reload(); // resume draft
      await page.getByRole('button', { name: /continue|next/i }).click();
      await expect.poll(async () => (await page.locator('.wizard-panel input:visible, .wizard-form-panel input:visible').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))).includes('20'), { message: 'draft values restored from IndexedDB', timeout: 8000 }).toBeTruthy();
    }
    const stepBefore = await page.locator('.wizard-step-count').textContent();
    await page.getByRole('button', { name: /continue|next/i }).click();
    await expect(page.locator('.wizard-step-count')).not.toHaveText(stepBefore ?? '');
  }
  await page.setInputFiles('input[type=file]', path.join(import.meta.dirname, 'fixtures/payroll.pdf'));
  await expect(page.getByText('payroll.pdf').first()).toBeVisible();
  await page.getByRole('button', { name: /submit/i }).first().click();
  await page.getByRole('button', { name: /confirm/i }).click();
  await expect(page.getByText(/submitted/i).first()).toBeVisible();
  await page.goto('/supplier/assessments');
  await expect(page.getByText(FAC).first()).toBeVisible();
  await expect(page.getByText(/(above|near|below) benchmark/i).first()).toBeVisible();
  await page.goto('/supplier/dashboard');
  await expect(page.getByText(/latest assessment/i)).toBeVisible();
  await logout(page);

  // 12–13 admin sees the submitted report + analytics
  await login(page, 'Alex Chen');
  await page.goto('/admin/reports');
  const row = page.locator('tr', { hasText: FAC });
  await expect(row).toContainText(/submitted/i);
  await page.goto('/admin/analytics');
  await expect(page.locator('.recharts-wrapper').first()).toBeVisible();
  expect(errors).toEqual([]);
});
