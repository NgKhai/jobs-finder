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
export const discoverQuery = z
  .object({
    view: z.enum(['recommended', 'all', 'needs-info']).default('recommended'),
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
  sourceCount: z.number().int().positive(),
  needsInfo: z.boolean(),
});
export const listResult = z.object({
  items: z.array(listing),
  total: z.number(),
  nextCursor: z.string().nullable(),
  dataset: z.enum(['fixture', 'local', 'private']),
  snapshot: id,
});
export const detailResult = listing.extend({
  reason: z.string(),
  body: z.string(),
  sources: z.array(source).min(1),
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
