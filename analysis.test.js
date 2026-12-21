import test from 'node:test';
import assert from 'node:assert/strict';
import { deduplicate } from './analysis.js';

test('gộp bài đăng chéo và giữ cả hai nguồn', () => {
  const entries = deduplicate([
    { text: 'Tuyển Junior Backend PostgreSQL HCM', url: 'a' },
    { text: 'TUYỂN Junior Backend   PostgreSQL HCM\nẨn bớt', url: 'b' },
  ]);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].sources.map(s => s.url), ['a', 'b']);
});
