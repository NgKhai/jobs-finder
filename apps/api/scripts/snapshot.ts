import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import {
  groupsSchema,
  postSchema,
  reportSchema,
  profileSchema,
  usageSchema,
  quotaSchema,
  type Report,
} from '@jobs/contracts';
import { searchKey, priorities } from '@jobs/shared';
import { parseConfig, identifyPost } from '../../worker/collector.ts';
import { deduplicate } from '../../worker/analysis.ts';
import { cacheKey, model } from '../../worker/codex.ts';
import { summarize } from '../../worker/usage.ts';
import { fixture } from './fixture.ts';

export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type Post = ReturnType<typeof postSchema.parse>;
const contentKey = (text: string) => hash(text.replace(/\s+/g, ' ').toLowerCase());
function check(ok: unknown, code: string): asserts ok {
  if (!ok) throw Error(code);
}

export function reconcile(posts: Post[], groups: string[], report: Report) {
  const urlMap = new Map<string, Post>();
  const ids = new Set<string>();
  for (const post of posts) {
    const ref = identifyPost(post.url);
    check(
      ref?.id === post.id &&
        ref?.url === post.url &&
        groups.includes(post.group) &&
        post.url.startsWith(post.group),
      'INVALID_POST_SOURCE',
    );
    check(!ids.has(post.id) && !urlMap.has(post.url), 'DUPLICATE_POST');
    urlMap.set(post.url, post);
    ids.add(post.id);
  }
  const unique = deduplicate(posts);
  const original = new Map(unique.map((entry) => [contentKey(entry.text), entry]));
  const seen = new Set<string>();
  const totals = { strong: 0, review: 0, low: 0 };
  const matches = { strong: 0, review: 0, low: 0 };
  const categories: Record<string, number> = {};
  const contents = report.entries.map((entry) => {
    const key = contentKey(entry.text);
    const raw = original.get(key);
    check(raw?.text === entry.text && !seen.has(key), 'CONTENT_MISMATCH');
    seen.add(key);
    check(raw.sources.length === entry.sources.length, 'SOURCE_COUNT_MISMATCH');
    for (const source of entry.sources) {
      const post = urlMap.get(source.url);
      check(
        post &&
          post.firstSeenAt === source.firstSeenAt &&
          post.group === source.group &&
          raw.sources.some((s: { url: string }) => s.url === source.url),
        'SOURCE_MISMATCH',
      );
      urlMap.delete(source.url);
    }
    categories[entry.category] = (categories[entry.category] ?? 0) + 1;
    check(
      (entry.category === 'hiring') === Boolean(entry.roles.length) && entry.fit === entry.roles[0]?.fit,
      'CATEGORY_MISMATCH',
    );
    if (entry.fit) matches[entry.fit]++;
    const titles = new Map<string, number>();
    const jobs = entry.roles.map((role) => {
      totals[role.fit]++;
      const title = searchKey(role.title);
      const ordinal = titles.get(title) ?? 0;
      titles.set(title, ordinal + 1);
      const id = hash(JSON.stringify([key, title, ordinal]));
      const rank = priorities.indexOf(role.priority) + (role.fit === 'low' ? 10 : 0);
      const search = searchKey([role.title, role.skills, role.location, entry.text].join(' '));
      const needsInfo =
        role.title === 'Chưa rõ vị trí' ||
        (!role.experience && !role.location && (!role.skills || entry.text.length < 180));
      return { ...role, id, rank, search, needsInfo };
    });
    return { key, entry, jobs };
  });
  check(urlMap.size === 0 && original.size === seen.size, 'UNMATCHED_POSTS');
  const summary = {
    total: posts.length,
    unique: seen.size,
    duplicates: posts.length - seen.size,
    categories,
    matches,
  };
  check(isDeepStrictEqual(summary, report.summary), 'SUMMARY_MISMATCH');
  const roles = contents.flatMap((c) => c.jobs);
  return {
    contents,
    stats: {
      ...summary,
      roles: roles.length,
      roleMatches: totals,
      needsInfo: roles.filter((j) => j.needsInfo).length,
      hiringUrls: contents.reduce((n, c) => n + (c.jobs.length ? c.entry.sources.length : 0), 0),
      multiSource: contents.filter((c) => c.entry.sources.length > 1).length,
      multiRole: contents.filter((c) => c.jobs.length > 1).length,
      missingLocation: roles.filter((j) => !j.location).length,
      missingExperience: roles.filter((j) => !j.experience).length,
    },
  };
}

export function readSnapshot(scope: 'fixture' | 'local', root = '.') {
  const manifest: Record<string, string> = {};
  function read(file: string) {
    const raw = readFileSync(join(root, file), 'utf8');
    manifest[file] = hash(raw);
    return raw.replace(/^\uFEFF/, '');
  }
  const json = (file: string): unknown => JSON.parse(read(file));
  const lines = (file: string): unknown[] =>
    existsSync(join(root, file))
      ? read(file)
          .split(/\r?\n/)
          .filter(Boolean)
          .map((s) => JSON.parse(s))
      : [];
  const demo = scope === 'fixture' ? fixture() : undefined;
  const config = demo ? { groups: demo.groups } : parseConfig(groupsSchema.parse(json('groups.json')));
  const profile = demo ? null : profileSchema.parse(json('data/profile.json'));
  const posts =
    demo?.posts ??
    readdirSync(join(root, 'data/posts'))
      .filter((n) => /^post-.*\.json$/.test(n))
      .sort()
      .map((n) => {
        const post = postSchema.parse(json('data/posts/' + n));
        check(n === 'post-' + post.id + '.json', 'INVALID_FILENAME');
        return post;
      });
  const report = reportSchema.parse(demo?.report ?? json('data/analysis-codex.json'));
  const { contents, stats } = reconcile(posts, config.groups, report);
  const cache = new Map<string, string>();
  if (profile && report.model === model) {
    for (const { entry } of contents) {
      const key = cacheKey(entry.text, profile);
      const path = 'data/codex-cache/' + key + '.json';
      if (!existsSync(join(root, path))) continue;
      const result = json(path);
      if (isDeepStrictEqual(result, { category: entry.category, roles: entry.roles }))
        cache.set(key, JSON.stringify(result));
    }
  }
  const usage = demo ? [] : lines('data/codex-usage.jsonl').map((x) => usageSchema.parse(x));
  const quota = demo ? [] : lines('data/codex-quota.jsonl').map((x) => quotaSchema.parse(x));
  const id = hash(JSON.stringify(['m2-v1', scope, demo ?? manifest]));
  return {
    id,
    scope,
    model: report.model,
    contents,
    posts,
    config,
    manifest,
    profile,
    cache,
    usage,
    quota,
    stats,
    metrics: summarize(usage),
  };
}
export type Snapshot = ReturnType<typeof readSnapshot>;
