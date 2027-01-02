import { test, expect } from '@playwright/test';
const path = '/api/v1/jobs';
test('isolated fixture, validation, stable cursor and sources', async ({ request }) => {
  const get = async (q: string) => (await request.get(path + q)).json();
  const page = await get('?limit=1');
  expect(page).toMatchObject({
    dataset: 'fixture',
    total: 25,
    items: [{ title: 'Junior Backend Engineer', score: 92, sourceCount: 2 }],
  });
  const detail = await get('/' + page.items[0].id);
  expect(detail.sources).toHaveLength(2);
  expect(detail.related[0].title).toBe('QA Analyst');
  expect((await get('?limit=1&cursor=' + page.nextCursor)).items[0].id).not.toBe(detail.id);
  expect((await get('?view=all')).total).toBe(27);
  expect((await get('?view=needs-info')).total).toBe(1);
  expect((await get('?fit=strong')).total).toBe(2);
  expect((await get('?view=all&q=FLUTTER')).total).toBe(5);
  expect((await get('?priority=junior_backend')).total).toBe(1);
  for (const q of ['?limit=101', '?foo=x', '?cursor=invalid', '?view=bad', '?sort=id'])
    expect((await request.get(path + q)).status()).toBe(400);
  expect((await request.get(path + '?cursor=' + '0'.repeat(64) + ':' + detail.id)).status()).toBe(409);
  expect((await request.get(path + '/' + '0'.repeat(64))).status()).toBe(404);
});
test('discover list, original JD, related roles and search', async ({ page }) => {
  await page.goto('/app/discover');
  const article = page.locator('article');
  await expect(article.getByRole('heading', { name: 'Junior Backend Engineer' })).toBeVisible();
  await expect(article.getByRole('link', { name: /Facebook/ })).toHaveCount(2);
  await expect(article.getByRole('link', { name: /Facebook/ }).first()).toHaveAttribute(
    'href',
    /posts\/1000\/$/,
  );
  await expect(article).toContainText('Orbit Labs');
  await article.getByRole('button', { name: /QA Analyst/ }).click();
  await expect(article.locator('h2')).toHaveText('QA Analyst');
  await page.getByLabel('Next').click();
  await expect(page.getByText(/21–25/)).toBeVisible();
  await page.getByLabel('Previous').click();
  await page.getByRole('searchbox').fill('absent');
  await expect(page.getByText('No jobs found', { exact: false })).toBeVisible();
  await page.getByText('Reset filters').click();
  await page.getByRole('navigation').getByText('Needs more info').click();
  await expect(article).toContainText('Unspecified');
});
test('mobile list first and Vietnamese details', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/app/discover');
  await page.getByLabel('Language').selectOption('vi');
  await page.getByText('Dữ liệu mẫu').waitFor();
  await expect(page.locator('article')).toBeHidden();
  await page
    .getByRole('button', { name: /Junior Backend/ })
    .first()
    .click();
  await expect(page.locator('article')).toContainText('Bài đăng gốc');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.getByText('Trở lại danh sách').click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await page.getByLabel('Ngôn ngữ').selectOption('en');
  await expect(page.getByLabel('Language')).toBeVisible();
});

test('duplicate review can be opened and dismissed from Discover', async ({ page }) => {
  await page.goto('/app/discover');
  await page.getByRole('button', { name: 'Review duplicates' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('No pairs in this group.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
