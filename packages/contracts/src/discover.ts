import { z } from 'zod';
export const groupsSchema = z.object({
  intervalMinutes: z.number(),
  scrolls: z.number(),
  postsPerGroup: z.number().optional(),
  groups: z.array(z.string()),
});
const fit = z.enum(['strong', 'review', 'low']);
const priority = z.enum([
  'junior_backend',
  'software_backend',
  'fullstack_mobile',
  'fresher',
  'intern',
  'relocation',
  'other',
]);
const id = z.string().regex(/^[a-f0-9]{64}$/);
const score = z.number().int().min(0).max(100);
const filter = z.string().trim().min(1).max(100).optional();
export const discoverQuery = z
  .object({
    runId: z.uuid().optional(),
    view: z.enum(['recommended', 'all', 'needs-info', 'saved', 'hidden']).default('recommended'),
    location: filter,
    experience: filter,
    skill: filter,
    source: filter,
    company: filter,
    deadline: z.enum(['active', 'soon', 'expired', 'unknown']).optional(),
    grouping: z.enum(['multiple', 'suspected', 'merged']).optional(),
    mode: z.enum(['remote', 'hybrid', 'onsite', 'unknown']).optional(),
    level: z.enum(['intern', 'fresher', 'junior', 'middle', 'senior', 'unknown']).optional(),
    salary: z.enum(['stated', 'unknown']).optional(),
    read: z.enum(['read', 'unread']).optional(),
    saved: z.enum(['yes', 'no']).optional(),
    completeness: z.enum(['complete', 'needs-info']).optional(),
    minSalary: z.coerce.number().int().min(0).max(10000).optional(),
    minScore: z.coerce.number().int().min(0).max(100).optional(),
    since: z.iso.date().optional(),
    q: z.string().trim().max(120).default(''),
    fit: fit.optional(),
    priority: priority.optional(),
    sort: z.enum(['priority', 'score', 'newest']).default('priority'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z
      .string()
      .max(256)
      .regex(/^[a-f0-9]{64}:[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
export const jobId = id;
const source = z.object({
  url: z.url({ protocol: /^https$/ }),
  group: z.string(),
  firstSeenAt: z.iso.datetime(),
});
const base = z.object({
  title: z.string().min(1),
  location: z.string().nullable(),
  experience: z.string().nullable(),
  skills: z.string().nullable(),
  score,
  fit,
  priority,
});
const listing = base.extend({
  id,
  firstSeenAt: z.iso.datetime(),
  sourceCount: z.number().int().nonnegative(),
  employer: z.string().nullable().optional(),
  salary: z.string().nullable().optional(),
  postedAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  workMode: z.string().nullable().optional(),
  seniority: z.string().nullable().optional(),
  inactive: z.boolean().optional(),
  merged: z.boolean().optional(),
  suspected: z.boolean().optional(),
  needsInfo: z.boolean(),
  saved: z.boolean(),
  hidden: z.boolean(),
  read: z.boolean(),
  revision: z.number().int(),
});
export const listResult = z.object({
  items: z.array(listing),
  total: z.number(),
  nextCursor: z.string().nullable(),
  dataset: z.enum(['fixture', 'local', 'private']),
  snapshot: id,
});
export const detailResult = listing.extend({
  notes: z.string(),
  supplement: z.string().nullable(),
  jdRevision: z.number(),
  reason: z.string(),
  body: z.string(),
  sources: z.array(source),
  members: z.array(z.object({ id, title: z.string() })).optional(),
  related: z.array(z.object({ id, title: z.string(), score })),
});
export type Listing = z.infer<typeof listing>;
export const reportSchema = z.object({
  model: z.string().min(1),
  summary: z.object({
    total: z.number(),
    unique: z.number(),
    duplicates: z.number(),
    categories: z.record(z.string(), z.number()),
    matches: z.record(z.string(), z.number()),
  }),
  entries: z
    .array(
      z.object({
        text: z.string().min(1),
        sources: z.array(source).min(1),
        category: z.enum(['hiring', 'advertisement', 'unknown', 'seeking', 'discussion']),
        fit: fit.optional(),
        roles: z.array(
          base.extend({
            location: z.string(),
            experience: z.string(),
            skills: z.string(),
            reason: z.string().min(1),
          }),
        ),
      }),
    )
    .min(1),
});
export type Report = z.infer<typeof reportSchema>;
export const postSchema = source.extend({ id: z.string().min(1), text: z.string().min(1) });
export const profileSchema = z
  .object({
    years: z.number().nonnegative(),
    summary: z.string(),
    skills: z.array(z.string()),
    targets: z.array(z.string()),
    avoid: z.array(z.string()),
  })
  .passthrough();
export const usageSchema = z
  .object({
    time: z.iso.datetime(),
    model: z.string(),
    count: z.number(),
    usage: z
      .object({
        input_tokens: z.number(),
        output_tokens: z.number(),
        cached_input_tokens: z.number().optional(),
        reasoning_output_tokens: z.number().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();
const quotaWindow = z.object({ usedPercent: z.number(), resetsAt: z.number() }).passthrough();
export const quotaSchema = z
  .object({ time: z.iso.datetime(), primary: quotaWindow, secondary: quotaWindow })
  .passthrough();
const revision = z.number().int().nonnegative();
const notes = z.string().max(4000);
const body = z.string().trim().min(1).max(30000);
export const statePatch = z
  .strictObject({
    revision,
    read: z.boolean().optional(),
    hidden: z.boolean().optional(),
    saved: z.boolean().optional(),
    notes: notes.optional(),
  })
  .refine((x) => Object.keys(x).length > 1);
export const feedbackSchema = z.strictObject({
  reason: z.enum(['stack', 'level', 'location', 'salary', 'company', 'incorrect', 'expired', 'other']),
  comment: z.string().trim().max(1000),
});
export const jdSchema = z.strictObject({ body, revision });
export const importSchema = z.strictObject({
  body,
  notes,
  url: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .nullable(),
});
const criterion = z.string().trim().max(500);
export const prefsSchema = z.strictObject({
  revision,
  order: z
    .array(priority)
    .length(priority.options.length)
    .refine((v) => new Set(v).size === v.length),
  titles: criterion,
  technologies: criterion,
  avoid: criterion,
  experience: criterion,
  location: criterion,
  mode: criterion,
  contract: criterion,
  salary: criterion,
  required: criterion,
  preferred: criterion,
});
export const settingsSchema = z.strictObject({
  revision,
  theme: z.enum(['light', 'dark', 'system']),
  language: z.enum(['en', 'vi']),
  layout: z.enum(['split', 'table', 'cards']),
});
export const importList = z.array(
  z.object({
    id: z.string(),
    body: z.string(),
    url: z.string().nullable(),
    notes: z.string(),
    created_at: z.string(),
  }),
);
const counts = z.array(z.object({ label: z.string(), count: z.number() }));
const summaryJob = z.object({ id, title: z.string(), score });
export const overviewSchema = z.object({
  posts: z.number(),
  roles: z.number(),
  recommended: z.number(),
  missing: z.number(),
  saved: z.number(),
  hidden: z.number(),
  updated: z.string().nullable(),
  timeline: counts,
  locations: counts,
  skills: counts,
  distribution: counts,
  latest: z.array(summaryJob),
  recent: z.array(summaryJob),
});
export type Prefs = z.infer<typeof prefsSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Detail = z.infer<typeof detailResult>;
export type Change = z.infer<typeof statePatch>;
export const duplicateChange = z.strictObject({
  left: jobId,
  right: jobId,
  snapshot: jobId,
  revision: z.int().nonnegative(),
  action: z.enum(['merge', 'separate', 'undo']),
});
