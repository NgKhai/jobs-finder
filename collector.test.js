import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { parseConfig, scanGroup, LoginRequired } from './collector.js';

const group = 'https://www.facebook.com/groups/jobs/';
test('chuẩn hóa danh sách nhóm và từ chối domain khác', () => {
  const config = { intervalMinutes: 30, scrolls: 2, groups: [group, group + '?ref=abc'] };
  assert.deepEqual(parseConfig(config).groups, [group]);
  assert.throws(() => parseConfig({ ...config, groups: ['https://example.org/groups/jobs/'] }));
});

test('Edge đọc feed giả lập, bỏ trùng, phát hiện bài mới và yêu cầu đăng nhập', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'jobs-feed-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const browser = await chromium.launch({ channel: 'msedge' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  let html = '<div role="feed"><div><a href="/groups/jobs/posts/12/?ref=feed">1h</a><div data-ad-preview="message">Tuyển backend</div></div></div>';
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  const scan = () => scanGroup(page, group, 0, directory);
  assert.equal((await scan()).added, 1);
  assert.equal((await scan()).added, 0);
  html += '<div role="article"><a href="/groups/jobs/permalink/13/">2h</a><div data-ad-comet-preview="message">Job mới</div></div>';
  const capped = await scanGroup(page, group, 300, directory, 1);
  assert.deepEqual(capped, { found: 1, added: 0, skipped: 0 });
  assert.equal((await scan()).added, 1);
  assert.equal((await readdir(directory)).length, 2);
  assert.equal(JSON.parse(await readFile(join(directory, 'post-12.json'))).text, 'Tuyển backend');
  html = `<body style="height:4000px">
    <div role="feed"><div><div role="article">
      <div data-ad-preview="message"><a href="/groups/other/posts/99/">Link tham khảo</a></div>
      <a href="/groups/jobs/posts/12/">1h</a>
    </div></div></div>
    <script>
      window.onscroll = () => {
        document.body.insertAdjacentHTML('beforeend', '<div role="article" style="position:fixed;top:100px"><a href="/groups/jobs/?multi_permalinks=14">3h</a><div data-ad-preview="message">Bài sau khi cuộn</div></div>');
      };
    </script>`;
  assert.equal((await scanGroup(page, group, 1, directory)).added, 1);
  assert.deepEqual((await readdir(directory)).sort(), ['post-12.json', 'post-13.json', 'post-14.json']);
  html = `<div role="feed"><div>
    <a href="#?abc" onmouseenter="this.href='/groups/jobs/posts/15/'">1 giờ</a>
    <div data-ad-rendering-role="story_message">Junior
      <span role="button" onclick="this.parentNode.textContent='Junior Backend'">Xem thêm</span>
    </div>
  </div></div>`;
  assert.equal((await scan()).added, 1);
  assert.equal(JSON.parse(await readFile(join(directory, 'post-15.json'))).text, 'Junior Backend');
  html = '<input type="password">';
  await assert.rejects(scan, LoginRequired);
});
