import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from './analysis.js';

test('giữ link đăng chéo, phân biệt luồng xử lý với lương', () => {
  const result = analyze([
    { text: 'Tuyển Junior Backend PostgreSQL HCM', url: 'a' },
    { text: 'TUYỂN Junior Backend   PostgreSQL HCM\nẨn bớt', url: 'b' },
    { text: 'Dev cần tìm hiểu luồng xử lý để chuyển sang BA' },
    { text: 'Em đang muốn tìm việc, có ai tuyển backend không?' },
  ]);
  assert.equal(result.summary.duplicates, 1);
  assert.deepEqual(result.entries[0].sources.map(s => s.url), ['a', 'b']);
  assert.equal(result.entries[0].fit, 'strong');
  assert.deepEqual(result.summary.categories, { hiring: 1, discussion: 1, seeking: 1 });
});

test('tách yêu cầu kinh nghiệm khỏi chức danh và chấm riêng từng vị trí', () => {
  const [entry] = analyze([{ text: [
    'HCM tuyển dụng',
    'IT Infrastructure Engineer',
    '- Có ít nhất 5 năm kinh nghiệm IT Infrastructure',
    'Junior Backend Developer',
    'Elixir, Phoenix',
  ].join('\n') }]).entries;
  assert.deepEqual(entry.roles.map(r => r.fit), ['low', 'strong']);
  assert.equal(entry.fit, 'strong');
  const [contract] = analyze([{ text: 'HCM tìm .NET Dev từ 4yoe' }]).entries;
  assert.equal(contract.fit, 'low');
  assert.match(contract.roles[0].evidence[0], /\.NET/);
});
