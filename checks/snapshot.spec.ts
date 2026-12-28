import { test, expect } from '@playwright/test';
test('401-post local baseline', async ({ page, request }) => {
  const get = async (q: string) => (await request.get('/api/v1/jobs' + q)).json();
  const ids = new Set<string>();
  let cursor = '';
  const counts: Record<string, number> = {};
  do {
    const list = await get('?view=all&limit=100' + (cursor ? '&cursor=' + cursor : ''));
    expect(list.dataset).toBe('local');
    expect(list.total).toBe(472);
    for (const row of list.items) {
      expect(ids.has(row.id)).toBe(false);
      ids.add(row.id);
      counts[row.fit] = (counts[row.fit] ?? 0) + 1;
    }
    cursor = list.nextCursor;
  } while (cursor);
  expect(ids.size).toBe(472);
  expect(counts).toEqual({ strong: 2, review: 25, low: 445 });
  const overview = await (await request.get('/api/v1/overview')).json();
  expect(overview).toMatchObject({ posts: 401, roles: 472, recommended: 25, missing: 11 });
  const salaries = await get('?view=all&minSalary=15');
  expect(salaries.total).toBeGreaterThanOrEqual(0);
  const recommended = await get('');
  expect(recommended.total).toBe(25);
  expect((await get('?view=needs-info')).total).toBe(11);
  expect(
    (await get('?view=needs-info&fit=review')).total + (await get('?view=needs-info&fit=strong')).total,
  ).toBe(2);
  await page.goto('/app/discover');
  await expect(page.locator('article h2')).toHaveText(recommended.items[0].title);
  await expect(page.locator('article a')).toHaveCount(recommended.items[0].sourceCount);
});
