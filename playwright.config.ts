import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45000,
  use: { channel: 'msedge', baseURL: 'http://localhost:5173' },
  webServer: [
    { command: 'pnpm dev:api', url: 'http://127.0.0.1:8787/api/v1/health', timeout: 120000 },
    { command: 'pnpm dev:web', url: 'http://localhost:5173', timeout: 120000 },
  ],
});
