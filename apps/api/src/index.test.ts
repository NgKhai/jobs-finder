import { it, expect } from 'vitest';
import app from './index';
import { demoPath, healthPath } from '@jobs/shared';
import { errorSchema } from '@jobs/contracts';
it.each([
  ['/api/v1/unknown', 404],
  [demoPath + '?limit=0', 400],
  [demoPath + '?limit=21', 400],
  [demoPath + '?owner=other', 400],
  [healthPath, 503],
] as const)('rejects %s', async (path, status) => {
  const response = await app.request(path);
  expect(response.status).toBe(status);
  expect(errorSchema.parse(await response.json()).error.requestId).toBeTruthy();
});
