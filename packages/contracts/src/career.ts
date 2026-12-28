import { z } from 'zod';
import { cv } from './cloud.ts';
export const pdfLimit = 1500000;
const label = z.string().trim().max(160);
const section = z.string().trim().max(4000).default('');
export const resume = cv.extend({
  fullName: label.default(''),
  contact: label.default(''),
  experience: section,
  projects: section,
  education: section,
  languages: section,
});
export type Resume = z.infer<typeof resume>;
export const statuses = [
  'Draft',
  'Applied',
  'Screening',
  'Technical Test',
  'Interview',
  'Offer',
  'Accepted',
  'Rejected',
  'Withdrawn',
  'No Response',
] as const;
export const channels = ['Facebook', 'Email', 'Website', 'Referral', 'Other'] as const;
export const application = z.strictObject({
  company: label,
  method: z.enum(channels),
  recipient: z.string().trim().max(500),
  notes: section,
  cvVersion: z.uuid().nullable(),
  status: z.enum(statuses),
  appliedAt: z.iso.date().nullable(),
});
export type Application = z.infer<typeof application>;
export const createApplication = application.extend({
  jobId: z.string().regex(/^(?:[a-f0-9]{64}|[A-Za-z0-9_-]{43})$/),
  allowDuplicate: z.boolean().default(false),
});
export const editApplication = application.extend({ revision: z.int().positive() });
export const profileName = label.min(1);
export const profileInput = z.strictObject({ name: profileName, snapshot: resume });
export const versionInput = z.strictObject({ previous: z.int().positive(), snapshot: resume });

export const applicationFilters = z.object({
  status: z.enum(statuses).optional(),
  jobId: z.string().max(64).optional(),
  cvVersion: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export const matchVersion = z.strictObject({ version: z.int().positive() });
