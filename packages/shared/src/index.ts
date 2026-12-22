export const healthPath = '/api/v1/health';
export const demoPath = '/api/v1/demo/jobs';
export const jobsPath = '/api/v1/jobs';
export function searchKey(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/\s+/g, ' ')
    .trim();
}
export const priorities = [
  'junior_backend',
  'software_backend',
  'fullstack_mobile',
  'fresher',
  'intern',
  'relocation',
  'other',
] as const;
