import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 2,
  fullyParallel: true,
  // The four-person test checks timing, so nothing else may compete with it for the processor.
  projects: [{ name: 'timing', grep: /four friends/ }, { name: 'rest', grepInvert: /four friends/, dependencies: ['timing'] }],
  outputDir: 'test-results',
  globalSetup: './tests/e2e/cameras.ts',
  expect: { timeout: 10_000 },
  use: { baseURL: 'http://localhost:8799' },
  webServer: process.env.BOOTH_URL ? undefined : {
    // BOOTH=python tests the single-file version, booth.py, instead.
    command: process.env.BOOTH === 'python' ? 'python booth.py' : 'node server/index.ts', url: 'http://localhost:8799/health', reuseExistingServer: false,
    env: { PORT: '8799', ATTEMPTS_PER_MINUTE: '1000' },
  },
})
