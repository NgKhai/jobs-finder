import { z } from 'zod';
export const kinds = z.enum([
  'SCAN_ALL',
  'SCAN_SOURCE',
  'ANALYZE_PENDING',
  'REANALYZE_JOB',
  'MATCH_CV',
  'PAUSE_WORKER',
  'RESUME_WORKER',
  'CHECK_SESSION',
]);
export const cmd = z.strictObject({
  kind: kinds,
  target: z.string().max(100).default(''),
  requestKey: z.uuid(),
});
export const groupURL = z
  .string()
  .regex(/^https:\/\/www\.facebook\.com\/groups\/[\w.-]+\/$/)
  .max(240);
export const groupSetup = z.strictObject({
  url: groupURL,
  label: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
});
const short = z.string().max(4000);
const count = z.int().nonnegative();
export const cv = z.strictObject({
  years: z.number().min(0).max(100),
  summary: short,
  skills: z.array(short).max(200),
  targets: z.array(short).max(100),
  avoid: z.array(short).max(100),
});
export const insight = z.strictObject({
  score: z.int().min(0).max(100),
  evidence: short,
  gaps: short,
  questions: short,
  recommendation: short,
});
const role = z.object({
  title: short.min(1),
  location: short,
  skills: short,
  experience: short,
  reason: short,
  score: z.int().min(0).max(100),
  fit: z.enum(['low', 'review', 'strong']),
  priority: z.enum([
    'junior_backend',
    'software_backend',
    'fullstack_mobile',
    'fresher',
    'intern',
    'relocation',
    'other',
  ]),
});
const window = z.object({ usedPercent: z.number().min(0).max(100), resetsAt: count });
export const quota = z.object({ primary: window, secondary: window, time: z.string() });
const source = z.object({
  url: z.string().regex(/^https:\/\/www\.facebook\.com\/groups\/[\w.-]+\/posts\/[\w-]+\/$/),
  group: groupURL,
  firstSeenAt: z.iso.datetime(),
  run: z.string().max(80),
});
const counters = z.object({ seen: count, known: count, duplicate: count, fresh: count });
export const boardOrigins = {
  topcv: 'https://www.topcv.vn/',
  vietnamworks: 'https://www.vietnamworks.com/',
  saramin: 'https://saramin.vn/',
  linkedin: 'https://www.linkedin.com/',
  itviec: 'https://itviec.com/',
  careerviet: 'https://careerviet.vn/',
  jobsgo: 'https://jobsgo.vn/',
} as const;
export const boardProvider = z.enum(['topcv', 'vietnamworks', 'saramin']);
export const mailProvider = z.enum(['linkedin', 'itviec', 'careerviet', 'jobsgo']);
export const provider = z.enum([...boardProvider.options, ...mailProvider.options]);
export type Provider = z.infer<typeof provider>;
const paths = {
  linkedin: /^jobs\/view\/(\d{5,16})\/$/,
  itviec: /^(?:it-jobs|viec-lam-it)\/[a-z0-9-]+-(\d{3,16})$/,
  careerviet:
    /^(?:vi|en)\/(?:search-job|tim-viec-lam|search-jobs)\/[a-z0-9-]+\.([A-Z0-9]{8})(?:\.html)?$/,
  jobsgo: /^viec-lam\/[a-z0-9-]+-(\d{6,16})\.html$/,
  topcv: /^viec-lam\/[a-z0-9-]+\/(\d+)\.html$/,
  vietnamworks: /^[a-z0-9-]+-(\d+)-jv$/,
  saramin: /^viec-lam\/[a-z0-9-]+-(\d{8}-\d{5})$/,
};
export function listingId(p: Provider, url: string) {
  const origin = boardOrigins[p];
  if (url.length > 600 || !url.startsWith(origin)) return;
  return paths[p].exec(url.slice(origin.length))?.[1];
}
export const boardMetadata = z.object({
  requisition: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{4,80}$/)
    .optional(),
  verifiedApply: z
    .string()
    .regex(/^https:\/\/boards-api\.greenhouse\.io\/v1\/boards\/[a-z0-9_-]+\/jobs\/\d+$/)
    .optional(),
  title: short.min(1),
  employer: short.nullable(),
  location: short.nullable(),
  salary: short.nullable(),
  workMode: short.nullable(),
  seniority: short.nullable(),
  postedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
});
const listing = z
  .object({
    type: z.literal('listing'),
    protocol: z.literal(2),
    provider,
    externalId: z.string().max(50),
    url: z.string(),
    firstSeenAt: z.iso.datetime(),
    run: z.string().max(80),
    observed: count,
    metadata: boardMetadata,
    text: z.string().min(1).max(100000),
    roles: z.array(role).min(1).max(20),
  })
  .refine((x) => listingId(x.provider, x.url) === x.externalId);
export const payload = z.discriminatedUnion('type', [
  listing,
  z.object({
    type: z.literal('content'),
    text: z.string().min(1).max(100000),
    roles: z.array(role).min(1).max(200),
    sources: z.array(source).min(1).max(200),
  }),
  z.object({
    type: z.literal('run'),
    id: z.uuid(),
    started: count,
    trigger: z.enum(['desktop', 'web']),
    totalPosts: count,
    summary: counters.extend({
      phase: short,
      roles: count,
      matches: count,
      analyzed: count,
      pending: count,
      tokens: count,
      calls: count,
    }),
    sources: z
      .array(
        counters.extend({
          url: z.union([groupURL, z.enum(Object.values(boardOrigins))]),
          reason: short,
        }),
      )
      .max(200),
  }),
  z.object({
    type: z.literal('usage'),
    id: z.string().max(100),
    run: z.string(),
    model: short,
    time: count,
    size: count,
    input: count,
    output: count,
    cached: count,
    unmetered: z.boolean(),
  }),
  z.object({ type: z.literal('quota'), value: quota }),
]);
export type Payload = z.infer<typeof payload>;
export const envelope = z.strictObject({
  generation: count,
  version: count,
  events: z
    .array(z.object({ id: z.string().regex(/^[a-f0-9]{64}$/), payload }))
    .min(1)
    .max(4),
});
export const heartbeat = z.object({
  busy: z.boolean(),
  phase: z.string().max(60),
  seen: count,
  group: count,
  pending: count,
  generation: count,
  version: count,
  lease: z.string().optional(),
  alert: z.string().max(100).optional(),
});
export const finish = z.object({
  lease: z.uuid(),
  generation: count,
  status: z.enum(['succeeded', 'failed', 'cancelled']),
  analysis: insight.optional(),
  message: z.string().max(160).optional(),
});
export const setup = z.strictObject({
  groups: z.array(groupURL).max(200),
  profile: cv,
  generation: count,
});
export const settingsCloud = z.object({
  profile: cv,
  threshold: z.int().min(1).max(100),
  version: count,
});
export const createPair = z.strictObject({ name: z.string().trim().min(1).max(80) });
export const approvePair = z.strictObject({ code: z.string().regex(/^[A-F0-9]{8}$/) });
export const exchange = z.strictObject({ secret: z.string().min(40).max(128) });
export type CommandKind = z.infer<typeof kinds>;
