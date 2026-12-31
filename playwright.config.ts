import { defineConfig, devices } from '@playwright/test'

const PORT = 5199
// The production build, for what only it has: the service worker (offline) and the manifest.
const PROD_PORT = 5198
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'Australia/Melbourne' }
const prod = { baseURL: `http://localhost:${PROD_PORT}` }
// Online backup goes to a made-up address that e2e/fakeSupabase.ts answers, never to the
// real project in .env.local (these win over .env files). So a server is never reused: one
// started some other way would have the real project's address.
const env = { VITE_SUPABASE_URL: 'https://rok-e2e.supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e' }

export default defineConfig({
  testDir: 'e2e',
  // Design PNGs are copied here by scripts/copy-baseline.mjs, so --update-snapshots can never touch design/.
  snapshotPathTemplate: '{testDir}/.baseline/{arg}{ext}',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      env,
    },
    {
      command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port ${PROD_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PROD_PORT}`,
      reuseExistingServer: false,
      env,
    },
  ],
  projects: [
    { name: 'chromium', testIgnore: /design-compare|offline/, use: { ...devices['Desktop Chrome'], ...phone } },
    { name: 'webkit', testIgnore: /design-compare|offline/, use: { ...devices['Desktop Safari'], ...phone } },
    { name: 'chromium-offline', testMatch: /offline/, use: { ...devices['Desktop Chrome'], ...phone, ...prod } },
    { name: 'webkit-offline', testMatch: /offline/, use: { ...devices['Desktop Safari'], ...phone, ...prod } },
    { name: 'design-compare', testMatch: /design-compare/, use: { ...devices['Desktop Chrome'], ...phone } },
  ],
})
