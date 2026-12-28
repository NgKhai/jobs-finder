import { z } from 'zod';
export * from './discover.ts';
export const sessionSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('local') }),
  z.object({ mode: z.literal('cloud'), user: z.object({ id: z.string(), email: z.email() }) }),
]);
export const healthSchema = z.object({ status: z.literal('ok'), database: z.literal('connected') });
export const querySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(20).default(10) })
  .strict();
export const jobSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  score: z.number().int().min(0).max(100),
  skills: z.array(z.string()),
  summary: z.string(),
});
export const jobsSchema = z.object({ items: z.array(jobSchema) });
export type DemoJob = z.infer<typeof jobSchema>;
export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }),
});
export * from './cloud.ts';

export * from './career.ts';
