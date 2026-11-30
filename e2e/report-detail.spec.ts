import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const fixtures = path.join(import.meta.dirname, 'fixtures');

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}

test('supplier Reports page offers a New report button that opens the cycle picker', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports');
  await page.getByRole('link', { name: /new report/i }).click();
  await expect(page).toHaveURL(/\/supplier\/reports\/new$/);
  await expect(page.getByRole('heading', { name: /choose a reporting cycle/i })).toBeVisible();
});

test('admin opens a full report page (no modal) with document preview tiles and a lightbox', async ({ page }) => {
  // supplier: complete a report with an image and a PDF
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new?assignmentId=assign-002');
  await expect(page.getByRole('heading', { name: /^wage report$/i })).toBeVisible();
  for (let step = 0; step < 6; step += 1) {
    for (const input of await page.locator('.wizard-form-panel input:visible').all()) {
      if ((await input.getAttribute('type')) === 'number' && ['', '0'].includes(await input.inputValue())) await input.fill('25');
    }
    const before = await page.locator('.wizard-step-count').textContent();
    await page.getByRole('button', { name: /continue/i }).click();
    await expect(page.locator('.wizard-step-count')).not.toHaveText(before ?? '');
  }
  await page.setInputFiles('input[type=file]', [path.join(fixtures, 'payslip.png'), path.join(fixtures, 'payroll-summary.pdf')]);
  await expect(page.getByText('payslip.png').first()).toBeVisible();
  await page.getByRole('button', { name: /submit report/i }).click();
  await page.getByRole('button', { name: /confirm/i }).click();
  await page.waitForURL(/assessments/);
  await page.getByRole('button', { name: /sign out/i }).click();

  // admin: open the report as a page
  await login(page, 'Alex Chen');
  await page.goto('/admin/reports');
  await page.locator('tr', { hasText: 'Braga Knitting Mill' }).filter({ hasText: '2026' }).getByRole('link', { name: /view report/i }).click();
  await expect(page).toHaveURL(/\/admin\/reports\/report-/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Braga Knitting Mill', level: 1 })).toBeVisible();
  await expect(page.getByText(/report information/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: /workforce/i })).toBeVisible();

  // documents: two tiles, the image thumbnail really renders
  const tiles = page.locator('.doc-tile');
  await expect(tiles).toHaveCount(2);
  const image = page.locator('.doc-tile img').first();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  // lightbox covers the screen (portal), closes with Escape
  await page.locator('.doc-tile', { hasText: 'payslip.png' }).getByRole('button', { name: /^open$/i }).click();
  const lightbox = page.locator('.doc-lightbox');
  await expect(lightbox).toBeVisible();
  const viewport = page.viewportSize()!;
  const box = (await lightbox.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(viewport.width - 2);
  expect(box.height).toBeGreaterThanOrEqual(viewport.height - 2);
  await page.keyboard.press('Escape');
  await expect(lightbox).toHaveCount(0);

  // back link returns to the list
  await page.getByRole('link', { name: /back to reports/i }).click();
  await expect(page).toHaveURL(/\/admin\/reports$/);
});

test('seeded report shows a sample-record tile; unknown report id shows not found', async ({ page }) => {
  await login(page, 'Morgan Lee');
  await page.goto('/admin/reports/report-001');
  await expect(page.getByRole('heading', { name: /Porto Main Factory/, level: 1 })).toBeVisible();
  await expect(page.locator('.doc-tile').first()).toContainText(/sample record/i);
  await page.goto('/admin/reports/does-not-exist');
  await expect(page.getByRole('heading', { name: /report not found/i, level: 1 })).toBeVisible();
});

test('reports page explains how reports are created', async ({ page }) => {
  await login(page, 'Alex Chen');
  await page.goto('/admin/reports');
  await expect(page.locator('.info-callout')).toContainText(/created and submitted by suppliers/i);
  await expect(page.locator('.info-callout').getByRole('link', { name: /reporting cycles/i })).toBeVisible();
});
