import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4600);

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  timeout: 15_000,
  workers: '75%',
  forbidOnly: !!process.env.CI,
  reporter: 'line',
  outputDir: '../test-results',
  use: { viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'America/Denver', hasTouch: true, isMobile: true, trace: 'retain-on-failure' },
  webServer: { command: 'npx tsx serve.ts', url: `http://127.0.0.1:${port}/`, cwd: import.meta.dirname, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 }, stdout: 'pipe', stderr: 'pipe' },
});
