import { defineConfig } from '@playwright/test';
const personal = process.env.CHECK_LOCAL_SNAPSHOT === '1' && !process.env.CI;
export default defineConfig({
  testDir: personal ? 'checks' : 'e2e',
  workers: 1,
  timeout: 45000,
  use: { channel: 'msedge', baseURL: 'http://localhost:5173' },
  webServer: [
    {
      command: personal
        ? 'pnpm dev:api'
        : `pnpm --filter @jobs/api fixture --var TEST_RUN:${Date.now()}`,
      url: 'http://127.0.0.1:8787/api/v1/health',
      timeout: 120000,
    },
    { command: 'pnpm dev:web', url: 'http://localhost:5173', timeout: 120000 },
  ],
});
