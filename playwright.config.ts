import { defineConfig } from '@playwright/test';

// A telepített Edge-et használja, így nem kell külön böngészőt letölteni.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5181',
    channel: 'msedge',
    locale: 'hu-HU',
    timezoneId: 'Europe/Budapest',
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:5181',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
