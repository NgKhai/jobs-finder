import type { Post } from './collector.ts';
import type { Entry, Profile, Fit } from './codex.ts';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { identifyPost } from './collector.ts';
import { inferCodex, model } from './codex.ts';

export function deduplicate(posts: Post[]) {
  const unique = new Map<string, Entry>();
  for (const { text, url, group, firstSeenAt } of posts) {
    const clean = text
      .normalize('NFKC')
      .replace(/[\u200b\ufeff]/g, '')
      .replace(/\s*(Ẩn bớt|See less)\s*$/i, '')
      .trim();
    const key = clean.replace(/\s+/g, ' ').toLowerCase();
    if (!key) throw new Error('Bài thiếu nội dung ' + url);
    if (!unique.has(key)) {
      unique.set(key, { text: clean, sources: [], category: 'unknown', roles: [] });
    }
    unique.get(key)!.sources.push({ url, group, firstSeenAt });
  }
  return [...unique.values()];
}

export async function analyze(posts: Post[], profile: Profile, directory: string, limit?: number) {
  const unique = deduplicate(posts).slice(0, limit);
  const entries = await inferCodex(unique, profile, directory);
  const categories: Record<string, number> = {};
  const recommendedByPriority: Record<string, number> = {};
  const matches = { strong: 0, review: 0, low: 0 };
  for (const entry of entries) {
    categories[entry.category] = (categories[entry.category] ?? 0) + 1;
    if (entry.roles.length) {
      entry.fit = entry.roles[0]!.fit as Fit;
      matches[entry.fit]++;
      if (entry.fit !== 'low') {
        const { priority } = entry.roles[0]!;
        recommendedByPriority[priority] = (recommendedByPriority[priority] ?? 0) + 1;
      }
    }
  }
  const total = entries.reduce((n, e) => n + e.sources.length, 0);
  const summary = {
    total,
    unique: entries.length,
    duplicates: total - entries.length,
    categories,
    matches,
    recommendedByPriority,
  };
  return { summary, entries };
}

export async function analyzeSavedPosts(directory = 'data', limit?: number) {
  const folder = join(directory, 'posts');
  await mkdir(folder, { recursive: true });
  const files = (await readdir(folder)).filter((file) => /^post-.*\.json$/.test(file)).sort();
  const posts = [];
  for (const file of files) {
    const post = JSON.parse(await readFile(join(folder, file), 'utf8'));
    if (!identifyPost(post.url) || !post.text?.trim())
      throw new Error('Bài thiếu link hoặc nội dung: ' + file);
    posts.push(post);
  }
  const profile = JSON.parse(
    await readFile(join(directory, 'profile.json'), 'utf8').catch((error) => {
      if (error.code === 'ENOENT')
        throw new Error('Tạo data/profile.json theo profile.example.json rồi chạy npm run analyze.');
      throw error;
    }),
  );
  const report = await analyze(posts, profile, directory, limit);
  Object.assign(report, { model });
  const path = join(directory, limit ? 'pilot-codex.json' : 'analysis-codex.json');
  const temp = path + '.' + process.pid + '.tmp';
  await writeFile(temp, JSON.stringify(report, null, 2));
  await rename(temp, path);
  console.log(path, report.summary);
  for (const entry of report.entries.filter((e) => e.fit && e.fit !== 'low').slice(0, 10)) {
    console.log(entry.fit, entry.roles[0]!.title, entry.sources[0]!.url);
  }
}
