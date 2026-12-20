import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { identifyPost } from './collector.js';
import { infer } from './semantic.js';

function fold(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');
}

const developer = /\b(back[ -]?end|software (engineer|developer)|phat trien phan mem|lap trinh vien|full[ -]?stack|dev|developer|mobile engineer|application engineer|node[. ]?js|elixir|flutter)\b|\.net\b/;
const qa = /\b(qa|qc|tester|test leader|automation test(?:ing)?)\b/;
const infrastructure = /\b(infrastructure|it infra|it helpdesk|network engineer|information security)\b/;

function segments(text) {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const headings = [];
  for (const [index, line] of lines.entries()) {
    const title = line.replace(/^[-*•]\s*/, '').replace(/^(vị trí|hiring)\s*:\s*/i, '').split(/:\s*(?=\d)|,\s|\.\s+(?=Offer)/)[0].trim();
    const role = fold(title);
    if (title.length > 120 || /^(co |yeu cau|it nhat|kinh nghiem|tieng |su dung|phat trien$|cuoi nam|neu ban|tu \d|giao tiep|tich hop|ung dung|biet |dam nhiem|lap trinh backend|frontend va backend)|\boi$/.test(role)) continue;
    if (/^(elixir|node[. ]?js|\.net|flutter)$/.test(role)) continue;
    if (/^(#|thanh thao|toi thieu|cong viec|linh vuc|du an|xay dung|gui cv|lo trinh|thiet ke|phat trien |ky nang|tech stack|chuong trinh|dan dat|dinh huong|\d+\+? nam)/.test(role)) continue;
    if (developer.test(role) || qa.test(role) || infrastructure.test(role) || /\b(nhan vien|thuc tap sinh|business analyst)\b/.test(role)) {
      headings.push({ title, index });
    }
  }
  if (!headings.length) return [{ title: lines[0].slice(0, 140), text }];
  if (headings.length === 1) return [{ title: headings[0].title, text }];
  const locations = lines.filter(line => /^(?:hcm|ha noi|hn|tp\.?hcm)\b/i.test(fold(line)) && line.length < 40);
  const header = lines.slice(0, headings[0].index).filter(line => !locations.includes(line)).join('\n');
  const shared = lines.filter(line => /^(dia diem|location|thoi gian):/.test(fold(line)));
  return headings.map(({ title, index }, i) => {
    const location = lines.slice(0, index).findLast(line => locations.includes(line));
    const body = lines.slice(index, headings[i + 1]?.index).filter(line => !locations.includes(line));
    return { title, text: [...body, location, ...shared, header].join('\n') };
  });
}

export function deduplicate(posts) {
  const unique = new Map();
  for (const { text, url, group, firstSeenAt } of posts) {
    const clean = text.normalize('NFKC').replace(/[\u200b\ufeff]/g, '').replace(/\s*(Ẩn bớt|See less)\s*$/i, '').trim();
    const key = clean.replace(/\s+/g, ' ').toLowerCase();
    if (!key) throw new Error('Bài thiếu nội dung ' + url);
    if (!unique.has(key)) {
      unique.set(key, { text: clean, sources: [] });
    }
    unique.get(key).sources.push({ url, group, firstSeenAt });
  }
  return [...unique.values()];
}

export async function analyze(posts, profile, directory) {
  const unique = deduplicate(posts);
  const entries = await infer(unique, profile, directory, segments);
  const categories = {};
  const matches = { strong: 0, review: 0, low: 0 };
  for (const entry of entries) {
    categories[entry.category] = (categories[entry.category] ?? 0) + 1;
    if (entry.roles.length) {
      entry.fit = Object.keys(matches).find(level => entry.roles.some(role => role.fit === level));
      matches[entry.fit]++;
    }
  }
  const summary = { total: posts.length, unique: entries.length, duplicates: posts.length - entries.length, categories, matches };
  return { summary, entries };
}

export async function analyzeSavedPosts(directory = 'data') {
  const folder = join(directory, 'posts');
  await mkdir(folder, { recursive: true });
  const files = (await readdir(folder)).filter(file => /^post-.*\.json$/.test(file)).sort();
  const posts = [];
  for (const file of files) {
    const post = JSON.parse(await readFile(join(folder, file), 'utf8'));
    if (!identifyPost(post.url) || !post.text?.trim()) throw new Error('Bài thiếu link hoặc nội dung: ' + file);
    posts.push(post);
  }
  const profile = JSON.parse(await readFile(join(directory, 'profile.json'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') throw new Error('Tạo data/profile.json theo profile.example.json rồi chạy npm run analyze.');
    throw error;
  }));
  const report = await analyze(posts, profile, directory);
  const path = join(directory, 'analysis.json');
  const temp = path + '.' + process.pid + '.tmp';
  await writeFile(temp, JSON.stringify(report, null, 2));
  await rename(temp, path);
  console.log(path, report.summary);
  for (const entry of report.entries.filter(e => e.fit && e.fit !== 'low').slice(0, 10)) {
    console.log(entry.fit, entry.roles[0].title, entry.sources[0].url);
  }
}
