import { test, expect } from '@playwright/test';
test('Vite proxy → Hono → local D1', async ({ request }) => {
  const response = await request.get('/api/v1/health');
  expect(await response.json()).toEqual({ status: 'ok', database: 'connected' });
  const list = await request.get('/api/v1/demo/jobs?limit=2');
  expect((await list.json()).items.map((j: { id: string }) => j.id)).toEqual(['demo-01', 'demo-02']);
  expect((await request.get('/api/v1/demo/jobs?limit=0')).status()).toBe(400);
});
test('browse fixtures, save, change language and theme', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByText('API connected')).toBeVisible();
  await page.getByRole('textbox').fill('Flutter');
  await expect(page.getByRole('heading', { name: 'Mobile Developer' })).toBeVisible();
  await page.getByRole('button', { name: 'Save job' }).click();
  await page.getByRole('link', { name: 'Saved jobs' }).click();
  await page.getByLabel('Theme').selectOption('dark');
  await page.getByLabel('Language').selectOption('vi');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { name: 'Khám phá việc làm' })).toBeVisible();
  await expect(page.getByText('74/100')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.getByRole('button', { name: 'Bỏ lưu' }).click();
  await expect(page.getByText('Không có kết quả')).toBeVisible();
});
