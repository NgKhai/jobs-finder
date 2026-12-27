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
