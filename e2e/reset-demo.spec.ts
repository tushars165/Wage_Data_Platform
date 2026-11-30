import { expect, test } from '@playwright/test';

test('when everything is submitted the picker explains the flow, and Reset demo data restores the sample cycles', async ({ page }) => {
  const submitted = (assign: string, fac: string) => ({ id: `report-${assign}`, assignmentId: assign, supplierId: 'sup-001', facilityId: fac, cycleId: 'cycle-2026-01', status: 'submitted', updatedAt: '2026-11-01T10:00:00Z', submittedAt: '2026-11-01T10:00:00Z', workerCategories: [], wageComponents: [] });
  await page.addInitScript((reports) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('wage-platform:records:wageReports', JSON.stringify(reports)); sessionStorage.setItem('seeded', '1'); }
  }, [submitted('assign-001', 'fac-001'), submitted('assign-002', 'fac-002')]);
  await page.goto('/login');
  await page.getByRole('button', { name: /Lin Wei/ }).click();
  await page.waitForURL(/\/supplier\/dashboard/);

  await page.goto('/supplier/reports/new');
  await expect(page.getByText(/all your reports are up to date/i)).toBeVisible();
  await expect(page.locator('.cycle-pick-card')).toHaveCount(0);
  await expect(page.locator('.flow-steps li')).toHaveCount(3);

  // restore the sample data
  await page.getByRole('button', { name: /reset demo data/i }).click();
  await Promise.all([page.waitForEvent('load'), page.getByRole('alertdialog').getByRole('button', { name: /^reset$/i }).click()]);
  await expect(page.locator('.cycle-pick-card')).toHaveCount(2);
});
