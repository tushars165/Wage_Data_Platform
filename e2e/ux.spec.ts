import { expect, test, type Page } from '@playwright/test';

// Block the service worker so route interception below is deterministic.
test.use({ serviceWorkers: 'block' });

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForURL(/\/(admin|supplier)\/dashboard/);
}

test('new report without a cycle shows a picker and opens the chosen report', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new');
  await expect(page.getByRole('heading', { name: /choose a reporting cycle/i })).toBeVisible();
  const cards = page.locator('.cycle-pick-card');
  await expect(cards).toHaveCount(2);
  await cards.first().click();
  await expect(page).toHaveURL(/assignmentId=assign-\d+/);
  await expect(page.getByRole('heading', { name: /^wage report$/i })).toBeVisible();
  await expect(page.locator('.wizard-summary')).toBeVisible();
  await expect(page.locator('.wizard-step')).toHaveCount(8);
});

test('supplier with no assigned cycles sees an empty state, not a blank table', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wage-platform:records:reportingAssignments', '[]'));
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports');
  await expect(page.locator('.empty-state').first()).toBeVisible();
  await page.goto('/supplier/reports/new');
  await expect(page.locator('.empty-state').first()).toBeVisible();
  await expect(page.locator('.cycle-pick-card')).toHaveCount(0);
});

test('no search results shows a search empty state that can be cleared', async ({ page }) => {
  await login(page, 'Alex Chen');
  await page.goto('/admin/suppliers');
  await page.getByPlaceholder(/search suppliers/i).fill('zzzz-no-match');
  const empty = page.locator('.empty-state.search');
  await expect(empty).toBeVisible();
  await empty.getByRole('button').first().click();
  await expect(page.locator('.empty-state')).toHaveCount(0);
  await expect(page.locator('.admin-table tbody tr').first()).toBeVisible();
});

test('lazy admin route shows the page skeleton while loading', async ({ page }) => {
  await page.route(/AdminAnalyticsPage-.*\.js/, async (route) => { await new Promise((resolve) => setTimeout(resolve, 1500)); await route.continue(); });
  await login(page, 'Alex Chen');
  await page.getByRole('link', { name: /analytics/i }).click();
  await expect(page.locator('.page-loader')).toBeVisible();
  await expect(page.getByRole('heading', { name: /regional analytics/i })).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.page-loader')).toHaveCount(0);
});

test('autosave stores changes without pressing Save draft', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new?assignmentId=assign-002');
  await expect(page.getByRole('heading', { name: /^wage report$/i })).toBeVisible();
  await page.getByRole('button', { name: /continue/i }).click();
  await expect(page.locator('.wizard-step-count')).toContainText('2');
  const field = page.locator('.wizard-form-panel input[type=number]').first();
  await field.fill('37');
  // no click on Save draft: wait until the debounced autosave has written the draft to IndexedDB
  await expect.poll(() => page.evaluate(() => new Promise<number | undefined>((resolve) => {
    const open = indexedDB.open('wage-platform-demo');
    open.onsuccess = () => { const request = open.result.transaction('drafts').objectStore('drafts').getAll(); request.onsuccess = () => resolve(request.result[0]?.values?.workerCategories?.[0]?.headcount); };
  })), { timeout: 6000 }).toBe(37);
  await page.reload();
  await page.getByRole('button', { name: /continue/i }).click();
  await expect.poll(async () => page.locator('.wizard-form-panel input[type=number]').first().inputValue(), { timeout: 8000 }).toBe('37');
});

test('autosave flushes a pending change when leaving the page quickly', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new?assignmentId=assign-002');
  await page.getByRole('button', { name: /continue/i }).click();
  await expect(page.locator('.wizard-step-count')).toContainText('2');
  await page.locator('.wizard-form-panel input[type=number]').first().fill('41');
  await page.getByRole('link', { name: /^dashboard$/i }).click(); // leave before the 1.2s debounce fires
  await expect(page).toHaveURL(/\/supplier\/dashboard/);
  await page.waitForTimeout(600); // let the in-flight IndexedDB write finish before a hard reload
  await page.goto('/supplier/reports/new?assignmentId=assign-002');
  await page.getByRole('button', { name: /continue/i }).click();
  await expect.poll(async () => page.locator('.wizard-form-panel input[type=number]').first().inputValue(), { timeout: 8000 }).toBe('41');
});

test('dialogs close with Escape and the backdrop, and focus the first field', async ({ page }) => {
  await login(page, 'Morgan Lee');
  await page.goto('/admin/suppliers');
  await page.getByRole('button', { name: /add supplier/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-labelledby', /.+/);
  await expect(dialog.locator('input').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: /add supplier/i }).click();
  await page.locator('.admin-dialog-backdrop').click({ position: { x: 8, y: 8 } });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('modal action footer spans the dialog and buttons share one baseline', async ({ page }) => {
  await login(page, 'Morgan Lee');
  await page.goto('/admin/suppliers');
  await page.getByRole('button', { name: /add supplier/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(500); // entrance animation
  const box = await page.getByRole('dialog').boundingBox();
  const footer = await page.locator('.admin-dialog .admin-form-actions').boundingBox();
  expect(Math.abs((footer?.width ?? 0) - (box?.width ?? 1))).toBeLessThan(2);
  const buttons = await page.locator('.admin-dialog .admin-form-actions button').all();
  const tops = await Promise.all(buttons.map(async (button) => (await button.boundingBox())?.y ?? 0));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
});

test('wizard footer buttons have equal height and baseline', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new?assignmentId=assign-002');
  await expect(page.getByRole('heading', { name: /^wage report$/i })).toBeVisible();
  const boxes = await Promise.all((await page.locator('.wizard-footer .wizard-buttons button').all()).map((button) => button.boundingBox()));
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  const heights = boxes.map((box) => Math.round(box?.height ?? 0));
  const tops = boxes.map((box) => box?.y ?? 0);
  expect(new Set(heights).size).toBe(1);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
});

test('changing the facility/cycle dropdown never lands on the submitted dead end', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/new?assignmentId=assign-001');
  await expect(page.getByRole('heading', { name: /^wage report$/i })).toBeVisible();
  const select = page.locator('.wizard-form-panel select').first();
  // already-submitted cycles are listed but cannot be chosen
  await expect(select.locator('option[disabled]')).not.toHaveCount(0);
  // switching to the other open assignment keeps the form, updates the URL and the header chips
  await select.selectOption('assign-002');
  await expect(page).toHaveURL(/assignmentId=assign-002/);
  await expect(page.locator('.wizard-context')).toContainText('Braga Knitting Mill');
  await expect(page.getByText(/this report has been submitted/i)).toHaveCount(0);
  // the choice survives a reload
  await page.reload();
  await expect(page.locator('.wizard-context')).toContainText('Braga Knitting Mill');
  await expect(page.getByRole('button', { name: /continue/i })).toBeVisible();
});

test('opening an already submitted report offers a way back', async ({ page }) => {
  await login(page, 'Lin Wei');
  await page.goto('/supplier/reports/report-001');
  await expect(page.getByText(/this report has been submitted/i)).toBeVisible();
  await page.getByRole('link', { name: /back to reports/i }).click();
  await expect(page).toHaveURL(/\/supplier\/reports$/);
});
