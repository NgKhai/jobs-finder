import type { Page } from 'playwright-core';
export type Post = { id: string; url: string; group: string; text: string; firstSeenAt?: string };
import { mkdir, rename, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function parseConfig({
  intervalMinutes,
  scrolls,
  groups,
  postsPerGroup = 0,
}: {
  intervalMinutes: number;
  scrolls: number;
  groups: string[];
  postsPerGroup?: number | undefined;
}) {
  if (
    !Number.isInteger(intervalMinutes) ||
    intervalMinutes < 1 ||
    intervalMinutes > 1440 ||
    !Number.isInteger(scrolls) ||
    scrolls < 0 ||
    scrolls > 500 ||
    !Array.isArray(groups) ||
    !Number.isInteger(postsPerGroup) ||
    postsPerGroup < 0
  ) {
    throw new Error(
      'Kiểm tra intervalMinutes (1–1440), scrolls (0–500), postsPerGroup (>=0) và mảng groups.',
    );
  }
  const urls = groups.map((value) => {
    const url = new URL(value);
    const match = url.pathname.match(/^\/groups\/([a-z0-9._-]+)\/?$/i);
    if (!match || !/^(www\.|m\.)?facebook\.com$/.test(url.host) || url.protocol !== 'https:') {
      throw new Error('Dùng URL dạng https://www.facebook.com/groups/ten-hoac-id/');
    }
    return 'https://www.facebook.com/groups/' + match[1] + '/';
  });
  return { intervalMinutes, scrolls, postsPerGroup, groups: [...new Set(urls)] };
}

export function identifyPost(href: string) {
  const url = new URL(href, 'https://www.facebook.com');
  if (!/^(www\.|m\.)?facebook\.com$/.test(url.host)) return;
  const match = url.pathname.match(/^\/groups\/([\w.-]+)\/(?:(?:posts|permalink)\/([\w-]+)\/?)?$/);
  if (!match) return;
  const id = match[2] || url.searchParams.get('multi_permalinks');
  if (!id || !/^[\w-]{1,120}$/.test(id)) return;
  return { id, url: 'https://www.facebook.com/groups/' + match[1] + '/posts/' + id + '/' };
}

export async function savePost(directory: string, post: Post) {
  await mkdir(directory, { recursive: true });
  const path = join(directory, 'post-' + post.id + '.json');
  let previous;
  try {
    previous = JSON.parse(await readFile(path, 'utf8'));
    const preview = previous.text.replace(/(…|\.\.\.)?\s*(Xem thêm|See more)\s*$/i, '').trim();
    if (
      preview === previous.text ||
      !post.text.startsWith(preview) ||
      post.text.length <= previous.text.length
    )
      return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const record = { ...post, firstSeenAt: previous?.firstSeenAt ?? new Date().toISOString() };
  await writeFile(path + '.tmp', JSON.stringify(record, null, 2));
  await rename(path + '.tmp', path);
  return !previous;
}

export class LoginRequired extends Error {}

export async function checkLogin(page: Page) {
  if (
    /^\/(login|checkpoint|two_step_verification|recover|auth_platform)(\/|\.|$)/.test(
      new URL(page.url()).pathname,
    ) ||
    (await page.locator('input[type=password]').first().isVisible())
  ) {
    throw new LoginRequired('Facebook yêu cầu xác thực. Chạy npm run login rồi khởi động lại.');
  }
}

const cards = '[role="feed"] > div, [role="article"]';
export const message =
  '[data-ad-rendering-role="story_message"], [data-ad-preview="message"], [data-ad-comet-preview="message"], [data-testid="post_message"]';
const links = 'a[href*="/posts/"], a[href*="/permalink/"], a[href*="multi_permalinks="]';

export async function readVisiblePosts(
  page: Page,
  seen: Set<string>,
  known?: (id: string, preview: string) => boolean,
) {
  const rows: { hrefs: string[]; text?: string; known?: boolean }[] = [];
  const candidates = page.locator(cards).filter({ has: page.locator(message) });
  const indexes = await candidates.evaluateAll((nodes, selector) => {
    const visible = [];
    for (const [index, node] of nodes.entries()) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) continue;
      const body = node.querySelector<HTMLElement>(selector);
      if (!body || node.parentElement?.closest('[role="article"]')) continue;
      if (body.closest('[role="article"]') !== node.closest('[role="article"]')) continue;
      if (node.dataset.jobsFinderRead === body.innerText) continue;
      visible.push(index);
    }
    return visible;
  }, message);
  for (const index of indexes) {
    const card = await candidates
      .nth(index)
      .elementHandle({ timeout: 600 })
      .catch(() => null);
    if (!card) continue;
    try {
      // Read the permalink before moving the pointer to the next post.
      const timestamp = await card.$('a[href*="#?"], ' + links);
      if (timestamp && (await timestamp.evaluate((a, selector) => !a.closest(selector), message))) {
        if (await timestamp.evaluate((a) => (a as HTMLAnchorElement).hash.startsWith('#?'))) {
          const hovered = await timestamp.hover({ timeout: 650 }).then(
            () => true,
            () => false,
          );
          if (hovered)
            await card.waitForSelector(links, { state: 'attached', timeout: 600 }).catch(() => {});
        }
      }
      const hrefs = await card.evaluate(
        (node, { message, links }) =>
          [...node.querySelectorAll<HTMLAnchorElement>(links)]
            .filter(
              (a) =>
                !a.closest(message) &&
                a.closest('[role="article"]') === node.closest('[role="article"]'),
            )
            .map((a) => a.href),
        { message, links },
      );
      const post = hrefs.map(identifyPost).find(Boolean);
      if (!post) {
        rows.push({ hrefs });
        continue;
      }
      if (seen.has(post.id)) continue;
      const body = await card.$(message);
      if (!body) continue;
      if (known && known(post.id, (await body.innerText()).trim())) {
        rows.push({ hrefs, known: true });
        continue;
      }
      const expand = await body.$(
        '[role=button]:text-is("Xem thêm"), [role=button]:text-is("See more")',
      );
      if (expand) {
        await expand.click({ timeout: 1400 }).catch(() => {});
        await expand.waitForElementState('hidden', { timeout: 800 }).catch(() => {});
      }
      const text = await card.evaluate((node, selector) => {
        const content = node.querySelector<HTMLElement>(selector)?.innerText;
        if (content) node.dataset.jobsFinderRead = content;
        return content?.trim();
      }, message);
      if (text) rows.push({ text, hrefs });
    } finally {
      await card.dispose();
    }
  }
  return rows;
}

export async function scanGroup(
  page: Page,
  group: string,
  scrolls: number,
  directory: string,
  postsPerGroup = 0,
) {
  const target = new URL(group);
  target.searchParams.set('sorting_setting', 'CHRONOLOGICAL');
  await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page
    .locator(message + ', input[type=password]')
    .first()
    .waitFor({ state: 'attached', timeout: 12000 })
    .catch(() => {});
  await checkLogin(page);
  const seen = new Set<string>();
  let added = 0;
  let skipped = 0;
  for (let step = 0; step <= scrolls; step++) {
    await checkLogin(page);
    const before = await page.evaluate(() => window.scrollY);
    const rows = await readVisiblePosts(page, seen);
    for (const row of rows) {
      const post = row.hrefs.map(identifyPost).find(Boolean);
      if (!post || !row.text) {
        skipped++;
        continue;
      }
      if (seen.has(post.id)) continue;
      seen.add(post.id);
      if (await savePost(directory, { ...post, group, text: row.text })) added++;
      if (seen.size === postsPerGroup) return { found: seen.size, added, skipped };
    }
    if (step < scrolls) {
      await page.evaluate(
        (y) => window.scrollTo(0, Math.max(y, window.scrollY) + window.innerHeight * 0.85),
        before,
      );
      await page.waitForTimeout(650);
      if (step % 25 === 24) console.log(group, { scrolls: step + 1, found: seen.size });
    }
  }
  if (!seen.size)
    throw new Error(
      'Không đọc được nội dung bài. Kiểm tra quyền vào nhóm, phiên đăng nhập hoặc giao diện Facebook.',
    );
  return { found: seen.size, added, skipped };
}
