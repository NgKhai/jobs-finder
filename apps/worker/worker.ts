import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

import { LoginRequired, parseConfig, scanGroup } from './collector.ts';
import { analyzeSavedPosts } from './analysis.ts';

const mode = process.argv[2] ?? '';

function analyze() {
  return analyzeSavedPosts('data', process.argv.includes('--pilot') ? 20 : undefined);
}

async function loadConfig() {
  const config = parseConfig(JSON.parse(await readFile('groups.json', 'utf8')));
  if (!config.groups.length)
    throw new Error('Thêm URL nhóm Facebook vào groups trong groups.json trước khi quét.');
  return config;
}

async function run() {
  for (const option of process.argv.slice(3)) {
    if (mode !== 'analyze' || option !== '--pilot') throw new Error('Tùy chọn không hợp lệ: ' + option);
  }
  if (mode === 'analyze') return analyze();
  if (!['start', 'scan', 'login'].includes(mode))
    throw new Error('Dùng npm run login, npm run scan, npm run analyze hoặc npm start.');
  const config = mode === 'login' ? null : await loadConfig();
  const context = await chromium.launchPersistentContext('data/edge', {
    channel: 'msedge',
    headless: mode !== 'login',
    viewport: { width: 1366, height: 900 },
  });
  const stop = new AbortController();
  context.on('close', () => stop.abort());
  process.once('SIGINT', () => stop.abort());
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    if (mode === 'login') {
      console.log(
        'Đăng nhập Facebook trong cửa sổ Edge riêng. Khi thấy bảng tin, đóng cửa sổ đó để lưu phiên.',
      );
      const closed = context.waitForEvent('close', { timeout: 0 });
      await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded' });
      await closed;
      return;
    }
    if (config && !stop.signal.aborted) {
      console.log(new Date().toLocaleString('vi-VN'), 'Quét', config.groups.length, 'nhóm');
      // Facebook resolves timestamp links reliably in the active tab.
      for (const group of config.groups) {
        if (stop.signal.aborted) return;
        try {
          const result = await scanGroup(
            page,
            group,
            config.scrolls,
            'data/posts',
            config.postsPerGroup,
          );
          console.log(group, result);
        } catch (error) {
          if (error instanceof LoginRequired || page.isClosed()) throw error;
          console.error(group, error instanceof Error ? error.message : 'Error');
          if (mode === 'scan') process.exitCode = 1;
        }
      }
      await analyze();
    }
  } finally {
    await context.close();
  }
}

run().catch((error) => {
  if (error.name === 'AbortError') return;
  console.error(error.message);
  process.exitCode = 1;
});
