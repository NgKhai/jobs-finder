import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { identifyPost } from './collector.js';

import { readFileSync, existsSync } from 'node:fs';

const profilePath = existsSync('data/profile.json') ? 'data/profile.json' : 'profile.example.json';
const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
profile.skills = profile.skills.map(({ pattern, fact }) => [new RegExp(pattern), fact]);

function fold(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');
}

const developer = /\b(back[ -]?end|software (engineer|developer)|phat trien phan mem|lap trinh vien|full[ -]?stack|dev|developer|mobile engineer|application engineer|node[. ]?js|elixir|flutter)\b|\.net\b/;
const qa = /\b(qa|qc|tester|test leader|automation test(?:ing)?)\b/;
const infrastructure = /\b(infrastructure|it infra|it helpdesk|network engineer|information security)\b/;

function classify(original) {
  const text = fold(original);
  if (/(?:em|minh|toi|dang|muon|can) tim (?:viec|job|co hoi)|looking for (?:a )?job|dang (?:dum|ho) cv|luong mong muon|open to work/.test(text)) return 'seeking';
  if (/ban (?:tk|tai khoan)|ma giam gia|dang ky khoa hoc/.test(text)) return 'advertisement';
  if (/\b(tuyen dung|tuyen|hiring|we are looking for|ung tuyen|hot job|vacancy|gui cv|cv gui ve|tim ung vien|tim dong doi)\b/.test(text)) return 'hiring';
  if (/chia se|bat dau tu dau|huong dan|chuyen (?:sang|huong)/.test(text)) return 'discussion';
  if ((developer.test(text) || qa.test(text)) &&
      (/lương/.test(original) || /\b(salary|offer|jd|inbox|can tim(?! hieu)|luong\s+\d)\b|\d\s*yoe\b/.test(text))) return 'hiring';
  return 'unknown';
}

function matchRole(title, description) {
  const role = fold(title);
  const text = fold(description);
  const evidence = profile.skills.filter(([pattern]) => pattern.test(text)).map(([, fact]) => fact);
  const reasons = [];
  const result = { title, evidence, reasons, fit: 'review' };
  const backend = /\b(back[ -]?end|software (engineer|developer)|lap trinh vien|phat trien phan mem)\b/.test(role);
  const relevant = developer.test(role) || /\b(flutter|elixir|node[. ]?js|dotnet)\b|\.net\b/.test(role);
  if (qa.test(role) || infrastructure.test(role) || !relevant) {
    reasons.push(qa.test(role) ? 'Thiên về kiểm thử' : infrastructure.test(role)
      ? 'Yêu cầu chuyên môn hạ tầng hoặc bảo mật' : 'Chưa thấy công việc phát triển phần mềm');
    result.fit = 'low';
  } else {
    evidence.push(profile.summary);
  }
  const years = text.match(/\b(\d{1,2})(?:\s*[-–]\s*\d+)?\s*\+?\s*(?:yoe\b|y(?:ears?|rs?)?\b|nam\b(?!\s*(?:sinh|nay|qua|20\d\d)))/);
  if (years && Number(years[1]) > profile.years) {
    reasons.push('Tin nêu ' + years[1] + ' năm, CV khoảng ' + profile.years + ' năm');
    if (Number(years[1]) > profile.years + 1) result.fit = 'low';
  } else if (!years && !/\b(fresher|junior|khong (?:yeu cau|can) kinh nghiem)\b/.test(text)) {
    reasons.push('Cần xác minh cấp bậc hoặc số năm kinh nghiệm');
  }
  if (/\b(senior|lead|principal)\b/.test(role) && !/\b(junior|fresher)\b/.test(role)) {
    reasons.push('Cấp bậc cao hơn hồ sơ hiện tại');
    result.fit = 'low';
  }
  if (!/\b(hcmc?|tphcm|ho chi minh|sai gon|remote)\b/.test(text)) {
    reasons.push(/\b(ha noi|hn|pho noi|da nang)\b/.test(text) ? 'Địa điểm ngoài TP.HCM' : 'Cần xác minh địa điểm');
  }
  if (relevant && result.fit !== 'low') {
    if (!profile.skills.some(([pattern]) => pattern.test(text))) reasons.push('Chưa xác nhận được công nghệ phù hợp');
    if (/tu van/.test(role)) reasons.push('Cần hỏi tỷ lệ lập trình so với tư vấn');
    if (/\b(java|spring boot|golang|python|php|ruby|rust)\b/.test(role)) {
      reasons.push(/\bnode[. ]?js\b|\.net\b/.test(role)
        ? 'Cần xác minh có thể chọn stack đã dùng trong dự án cá nhân hay phải thành thạo cả hai'
        : 'CV chưa thể hiện kinh nghiệm backend với stack chính này');
    }
    if (!reasons.length && (backend || evidence.length > 1)) result.fit = 'strong';
  }
  return result;
}

function matchPost(text) {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const headings = [];
  for (const [index, line] of lines.entries()) {
    const title = line.replace(/^[-*•]\s*/, '').replace(/^(vị trí|hiring)\s*:\s*/i, '').split(/:\s*(?=\d)|,\s|\.\s+(?=Offer)/)[0].trim();
    const role = fold(title);
    if (title.length > 120 || /^(co |yeu cau|it nhat|kinh nghiem|tieng |su dung|phat trien$|cuoi nam|neu ban|tu \d|giao tiep|tich hop|ung dung|biet |dam nhiem|lap trinh backend|frontend va backend)|\boi$/.test(role)) continue;
    if (/^(elixir|node[. ]?js|\.net|flutter)$/.test(role)) continue;
    if (developer.test(role) || qa.test(role) || infrastructure.test(role) || /\b(nhan vien|thuc tap sinh)\b/.test(role)) {
      headings.push({ title, index });
    }
  }
  if (!headings.length) return [matchRole(lines[0], text)];
  if (headings.length === 1) return [matchRole(headings[0].title, text)];
  const locations = lines.filter(line => /^(?:hcm|ha noi|hn|tp\.?hcm)\b/i.test(fold(line)) && line.length < 40);
  const header = lines.slice(0, headings[0].index).filter(line => !locations.includes(line)).join('\n');
  const shared = lines.filter(line => /^(dia diem|location|thoi gian):/.test(fold(line)));
  return headings.map(({ title, index }, i) => {
    const location = lines.slice(0, index).findLast(line => locations.includes(line));
    const body = lines.slice(index, headings[i + 1]?.index).filter(line => !locations.includes(line));
    return matchRole(title, [header, location, ...body, ...shared].join('\n'));
  });
}

export function analyze(posts) {
  const unique = new Map();
  for (const { text, url, group, firstSeenAt } of posts) {
    const clean = text.normalize('NFKC').replace(/[\u200b\ufeff]/g, '').replace(/\s*(Ẩn bớt|See less)\s*$/i, '').trim();
    const key = clean.replace(/\s+/g, ' ').toLowerCase();
    if (!key) throw new Error('Bài thiếu nội dung ' + url);
    if (!unique.has(key)) {
      const category = classify(key);
      const roles = category === 'hiring' ? matchPost(clean) : [];
      unique.set(key, { text: clean, category, roles, sources: [] });
    }
    unique.get(key).sources.push({ url, group, firstSeenAt });
  }
  const entries = [...unique.values()];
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
  const report = analyze(posts);
  const path = join(directory, 'analysis.json');
  const temp = path + '.' + process.pid + '.tmp';
  await writeFile(temp, JSON.stringify(report, null, 2));
  await rename(temp, path);
  console.log(path, report.summary);
  for (const entry of report.entries.filter(e => e.fit && e.fit !== 'low')) {
    console.log(entry.fit, entry.roles.filter(role => role.fit === entry.fit).map(role => role.title), entry.sources[0].url);
  }
}
