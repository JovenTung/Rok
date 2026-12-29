import { defineConfig, devices } from '@playwright/test'

const PORT = 5199
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'Australia/Melbourne' }

export default defineConfig({
  testDir: 'e2e',
  // Design PNGs are copied here by scripts/copy-baseline.mjs, so --update-snapshots can never touch design/.
  snapshotPathTemplate: '{testDir}/.baseline/{arg}{ext}',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
  projects: [
    { name: 'chromium', testIgnore: /design-compare/, use: { ...devices['Desktop Chrome'], ...phone } },
    { name: 'webkit', testIgnore: /design-compare/, use: { ...devices['Desktop Safari'], ...phone } },
    { name: 'design-compare', testMatch: /design-compare/, use: { ...devices['Desktop Chrome'], ...phone } },
  ],
})
