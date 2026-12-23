import { test, expect } from '@playwright/test';
test('guest reaches login, denied state and offline demo without any private reads', async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route('**/api/**', async (route) => {
    calls.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 401, json: {} });
  });
  await page.goto('/app/discover');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
    'href',
    '/api/v1/auth/google',
  );
  await page.goto('/login?error=denied');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByText('Explore the demo').click();
  await expect(page.locator('article h2')).toHaveText('Junior Backend Engineer');
  expect(calls).toEqual(['/api/v1/me']);
});
test('signed-in dashboard logs out via a protected POST', async ({ page }) => {
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({ json: { mode: 'cloud', user: { id: 'user-1', email: 'owner@example.org' } } }),
  );
  await page.route('**/api/v1/auth/logout', (route) => route.fulfill({ status: 204 }));
  await page.goto('/app/discover');
  await expect(page.locator('article h2')).toHaveText('Junior Backend Engineer');
  const pending = page.waitForRequest('**/api/v1/auth/logout');
  await page.getByRole('button', { name: 'Sign out' }).click();
  const req = await pending;
  expect(req.method()).toBe('POST');
  expect(req.headers()['x-jobs-csrf']).toBe('logout');
  await expect(page).toHaveURL(/\/login$/);
});
