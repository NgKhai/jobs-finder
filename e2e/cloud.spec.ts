import { test, expect } from '@playwright/test';
test('pair a fixture laptop, queue, cancel, manage source and revoke', async ({ page, request }) => {
  const endpoint = 'http://127.0.0.1:8787/api/v1/agent/';
  const pair = await request.post(endpoint + 'pairings', { data: { name: 'Fixture laptop' } });
  expect(pair.ok()).toBeTruthy();
  const { code, secret } = await pair.json();
  await page.goto('/app/devices');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByLabel('Pairing code').fill(code);
  await button('Pair device').click();
  await expect(page.getByRole('status')).toContainText('Saved');
  const exchange = await request.post(endpoint + 'pairings/exchange', { data: { secret } });
  expect(exchange.ok()).toBeTruthy();
  const { token } = await exchange.json();
  await page.reload();
  await expect(page.getByText('Fixture laptop')).toBeVisible();
  await button('Find Jobs').click();
  await page.getByText('View queue').click();
  await expect(page.getByText('SCAN_ALL')).toBeVisible();
  await button('Cancel').click();
  await expect(page.getByText('cancelled')).toBeVisible();
  await page.goto('/app/sources');
  await page.getByPlaceholder('Group name').fill('Sample group');
  await page.getByPlaceholder(/facebook.com/).fill('https://www.facebook.com/groups/example/');
  await button('Add source').click();
  await expect(page.getByText('Sample group')).toBeVisible();
  await button('Disable').click();
  await expect(button('Enable')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 790 });
  for (const path of ['activity', 'usage', 'notifications', 'sources', 'devices']) {
    await page.goto('/app/' + path);
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  page.once('dialog', (d) => d.accept());
  await button('Revoke').click();
  await expect(button('Revoke')).toHaveCount(0);
  expect(
    (await request.get(endpoint + 'config', { headers: { Authorization: 'Bearer ' + token } })).status(),
  ).toBe(401);
});

test('display standalone usage, command results and historical runs', async ({ page }) => {
  const data = {
    id: 'fixture',
    started: 1,
    trigger: 'desktop',
    sources: [],
    summary: { phase: 'Completed', tokens: 0, fresh: 1, seen: 1, known: 0, duplicate: 0, roles: 1 },
  };
  await page.route('**/api/v1/runs', (route) =>
    route.fulfill({
      json: [
        { ...data, hasResults: false },
        { ...data, id: 'linked', hasResults: true },
      ],
    }),
  );
  await page.route('**/api/v1/commands', (route) =>
    route.fulfill({
      json: [{ id: 'done', kind: 'MATCH_CV', created: 1, status: 'succeeded', result: 'succeeded' }],
    }),
  );
  await page.route('**/api/v1/usage', (route) =>
    route.fulfill({
      json: {
        quota: null,
        rows: [{ run: 'null', inputs: 10, outputs: 1, calls: 1, missing: 0, cached: 0 }],
      },
    }),
  );
  // Wait for the authenticated workspace to request its fixture before timing the render.
  const [commands] = await Promise.all([
    page.waitForResponse('**/api/v1/commands'),
    page.goto('/app/activity'),
  ]);
  expect(commands.ok()).toBeTruthy();
  await expect(page.getByText('succeeded', { exact: true })).toBeVisible();
  await expect(page.locator('details')).toHaveCount(2);
  await page.locator('summary').first().click();
  await expect(page.getByText('No roles linked to this run')).toBeVisible();
  await expect(page.locator('details a')).toHaveCount(1);
  await expect(page.locator('details a')).toHaveAttribute('href', '/app/discover?runId=linked');
  await page.goto('/app/usage');
  await expect(page.getByText('Direct analysis · 1 call')).toBeVisible();
});
