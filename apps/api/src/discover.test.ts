import { salaryCeiling } from './discover';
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
it('filters explicitly stated VND amounts without treating absent pay as zero', () => {
  expect(salaryCeiling('Lương 15–25 triệu')).toBe(25);
  expect(salaryCeiling('Up to 18.000.000 VND')).toBe(18);
  expect(salaryCeiling('2 years, $1200')).toBe(-1);
});
