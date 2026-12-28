import { test, expect } from '@playwright/test';
test('landing and demo stay public and isolated, reset only demo state', async ({ page }) => {
  const api: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) api.push(r.url());
  });
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Windows releases' })).toHaveAttribute(
    'href',
    'https://github.com/NgKhai/jobs-finder/releases',
  );
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  await page.getByLabel('Language').selectOption('vi');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tìm việc');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.getByLabel('Ngôn ngữ').selectOption('en');
  await page.getByRole('link', { name: 'Explore the demo' }).click();
  await page.evaluate(() => localStorage.setItem('workspace.test', 'keep'));
  await page.getByLabel('Filter roles').selectOption('remote');
  await page.getByText(/Sample resume/).click();
  await expect(page.getByText(/Skills in common/)).toContainText('TypeScript');
  await page.getByLabel('Demo application').selectOption('Interview');
  await page.getByRole('button', { name: 'Save job' }).click();
  await page.getByRole('link', { name: 'Applications' }).click();
  await page.reload();
  await expect(page.getByLabel('Demo application')).toHaveValue('Interview');
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  for (const name of ['Saved jobs', 'Applications']) {
    await page.getByRole('link', { name }).click();
    await expect(page.getByRole('article')).toHaveCount(0);
  }
  expect(await page.evaluate(() => localStorage.getItem('workspace.test'))).toBe('keep');
  expect(api).toEqual([]);
});
