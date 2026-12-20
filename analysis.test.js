import test from 'node:test';
import assert from 'node:assert/strict';
import { deduplicate } from './analysis.js';
import { assess, classify } from './semantic.js';

test('gộp bài đăng chéo và giữ cả hai nguồn', () => {
  const entries = deduplicate([
    { text: 'Tuyển Junior Backend PostgreSQL HCM', url: 'a' },
    { text: 'TUYỂN Junior Backend   PostgreSQL HCM\nẨn bớt', url: 'b' },
  ]);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].sources.map(s => s.url), ['a', 'b']);
});

test('loại chính văn bản cần phân loại khỏi các ví dụ tham chiếu', () => {
  const body = [1, 0];
  const groups = {
    seeking: [body, [0, 1]], hiring: [[0.8, 0.6]],
    advertisement: [[0, 1]], discussion: [[0, 1]], unknown: [[0, 1]],
  };
  assert.equal(classify(body, body, groups), 'hiring');
  assert.equal(classify([0, 1], [0, 1], { ...groups, discussion: [[0, -1]], advertisement: [[0, -1]], unknown: [[0, -1]] }), 'seeking');
});

test('thứ hạng thay đổi khi đảo mục tiêu và nhóm cần tránh', () => {
  const a = [1, 0];
  const b = [0, 1];
  const groups = { targets: [a], avoid: [b], cv: [a], skills: [b, a] };
  const score = model => assess('Developer', a, a, a, model, ['B', 'A']);
  assert.equal(score(groups).fit, 'strong');
  assert.equal(score(groups).evidence[0], 'A');
  assert.equal(score({ ...groups, targets: [b], avoid: [a] }).fit, 'low');
});
