import { it, expect } from 'vitest';
import app from './index';
import { jobsPath } from '@jobs/shared';
it('closes private routes outside local development', async () => {
  expect((await app.request('http://localhost' + jobsPath, {}, {})).status).toBe(404);
  expect(
    (
      await app.request(
        'http://localhost' + jobsPath,
        { headers: { Origin: 'https://example.com' } },
        { DISCOVER: 'local' },
      )
    ).status,
  ).toBe(404);
  expect((await app.request('https://example.com' + jobsPath, {}, { DISCOVER: 'local' })).status).toBe(
    404,
  );
});
