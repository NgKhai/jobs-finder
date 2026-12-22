import test from 'node:test';
import assert from 'node:assert/strict';
import { redact, validate } from './codex.js';
import { summarize } from './usage.js';

test('không cộng hai lần token cache và reasoning', () => {
  const totals = summarize([{}, {usage: {
    input_tokens: 90, cached_input_tokens: 50, output_tokens: 10, reasoning_output_tokens: 4
  }}]);
  assert.equal(totals.total, 100);
  assert.equal(totals.unmetered, 1);
});

const role = (score, priority = 'software_backend') => ({title:'Dev', reason:'API', skills:'REST', location:'', experience:'', score, priority});

test('xếp vị trí phù hợp nhất trước, giữ thứ tự bài theo id', () => {
  const posts = [
    {id:1, category:'discussion', roles:[]},
    {id:0, category:'hiring', roles:[54,55,80,79].map(score => role(score))}
  ];
  const result = validate({posts},2);
  assert.deepEqual(result[0].roles.map(r=>r.fit), ['strong','review','review','low']);
  assert.equal(result[1].category,'discussion');
});

test('ưu tiên hướng nghề nghiệp trước điểm, hạ thực tập và chuyển nơi ở', () => {
  const roles = [
    role(99,'relocation'), role(95,'intern'), role(88,'fresher'),
    role(83,'fullstack_mobile'), role(90), role(82,'junior_backend'),
    role(54,'junior_backend'), role(95,'other')
  ];
  const [post] = validate({ posts: [{ id:0, category:'hiring', roles }] }, 1);
  assert.deepEqual(post.roles.map(r => r.score), [82,90,83,88,95,99,54,95]);
  assert.deepEqual(post.roles.map(r => r.fit), ['strong','strong','strong','review','review','review','low','low']);
});

test('từ chối thiếu bài, trùng id, sai phân loại hoặc điểm', () => {
  const item = {id:0, category:'hiring', roles:[role(60)]};
  assert.throws(()=>validate({posts:[item]},2));
  assert.throws(()=>validate({posts:[item,item]},2));
  for (const change of [{roles:null},{category:'seeking'},{roles:[role(101)]},{roles:[role(60,'unknown')]},{id:1}]) {
    assert.throws(()=>validate({posts:[{...item,...change}]},1));
  }
});

test('bài tuyển không rõ vị trí không được đề xuất', () => {
  for (const roles of [[], [{...role(85), title:''}]]) {
    const [entry] = validate({posts:[{id:0, category:'hiring', roles}]},1);
    assert.equal(entry.roles[0].score, 0);
    assert.equal(entry.roles[0].fit, 'low');
  }
});

test('ẩn email, link và số điện thoại phổ biến trước khi gửi', () => {
  assert.equal(redact('Dev 1 năm abc@example.com 0901.234.567 https://example.com'),
    'Dev 1 năm [ẩn] [ẩn] [ẩn]');
});
