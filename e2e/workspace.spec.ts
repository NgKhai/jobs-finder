import { test, expect } from '@playwright/test';
test('overview, filters, layouts and private job state survive reload', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/app/overview');
  await expect(page.getByText('Latest recommendations')).toBeVisible();
  await page.getByRole('link', { name: 'Discover jobs' }).click();
  await button('Filters').click();
  await page.getByLabel('Minimum score').fill('92');
  await expect(page.getByText(/1–1 \/ 1$/)).toBeVisible();
  await button('Reset filters').click();
  await button('Table').click();
  await expect(page.locator('table tbody tr')).toHaveCount(20);
  await button('Cards').click();
  await expect(page.locator('.cards')).toBeVisible();
  await page.reload();
  await page.locator('.cards button').first().click();
  await expect(page.locator('article h2')).toHaveText('Junior Backend Engineer');
  await button('Mark as read').click();
  await expect(button('Mark as unread')).toBeVisible();
  await button('Feedback').click();
  await page.getByLabel('Comment').fill('Expected more details');
  await button('Submit feedback').click();
  await expect(button('Submit feedback')).toHaveCount(0);
  await button('Supplement JD').click();
  await page.locator('textarea').fill('Use TypeScript for API development');
  await button('Save changes').click();
  await expect(page.locator('article summary')).toContainText('Awaiting agent analysis');
  await button('Notes').click();
  await page.locator('textarea').fill('Review API skills');
  await button('Save changes').click();
  await expect(page.getByText('Review API skills', { exact: true })).toBeVisible();
  await button('Save job').click();
  await expect(button('Remove bookmark')).toBeVisible();
  await page.goto('/app/saved');
  await page.locator('.cards button').first().click();
  await expect(page.getByText('Review API skills', { exact: true })).toBeVisible();
  await button('Remove bookmark').click();
  await expect(page.getByText(/No jobs found/)).toBeVisible();
  await button('Split').click();
  await expect(button('Split')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/app/discover');
  await button('Hide').click();
  await expect(page.locator('article h2')).not.toHaveText('Junior Backend Engineer');
  await button('Hidden').click();
  await expect(page.locator('article h2')).toHaveText('Junior Backend Engineer');
  await button('Unhide').click();
  await expect(page.getByText(/No jobs found/)).toBeVisible();
});
test('manual imports, preferences and mobile overview', async ({ page }) => {
  await page.goto('/app/imports');
  await page.getByLabel('Job description').fill('Fixture role for review');
  await page.getByRole('button', { name: 'Add job' }).click();
  await page.locator('summary').filter({ hasText: 'Fixture role for review' }).click();
  await expect(page.locator('details p').first()).toHaveText('Fixture role for review');
  await page.goto('/app/preferences');
  await page.getByLabel('Target titles').fill('API engineer');
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/preferences') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(page.getByLabel('Target titles')).toHaveValue('API engineer');
  await page.setViewportSize({ width: 375, height: 780 });
  for (const p of ['overview', 'preferences', 'imports', 'discover']) {
    await page.goto('/app/' + p);
    await expect(page.locator('h1')).toBeVisible();
    if (p === 'discover') {
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
      await expect(page.getByLabel('Minimum score')).toBeVisible();
      const grid = await page.getByLabel('Minimum score').boundingBox();
      expect(grid?.width).toBeGreaterThan(120);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});
