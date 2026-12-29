import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Runs against the production build (playwright.config.ts), which has the service worker.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

/** The service worker has installed and precached everything. */
const offlineReady = (page: Page) => page.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active))

test('works offline after the first visit: days, sets and a renamed plate are all there (PRD §8)', async ({ page, context }) => {
  await open(page)
  await button(page, 'Push, pull, legs').click()
  await page.locator('[data-pick="pull"]').click()
  await page.locator('.tray-cta').click()
  const sheet = page.getByRole('dialog', { name: 'Add exercise' })
  await sheet.getByRole('button', { name: 'Lat pulldown' }).click()
  for (let i = 0; i < 3; i++) await page.locator('.dock-log').click()
  await button(page, 'Back to calendar').click()
  await button(page, 'Edit plates').click()
  await page.locator('[data-name="pull"]').fill('Back')
  await button(page, 'Done').click()
  expect(await offlineReady(page)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await page.locator('.days').waitFor()
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect(page.locator('[data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, Back')
  await expect(page.locator('[data-pick="pull"] .tray-name')).toHaveText('Back')
  await expect(page.locator('.tray-cta')).toHaveText('1 exercise, 3 sets')
  // The workout screen's code comes from the cache too.
  await page.locator('.tray-cta').click()
  await expect(page.locator('.workout-row .set')).toHaveCount(3)
  await expect(page.locator('.workout-title')).toHaveText('Back')
})

test('installs: manifest, icons and Home Screen tags', async ({ page }) => {
  await open(page)
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'Rok', short_name: 'Rok', display: 'standalone', start_url: '/', theme_color: '#e6ecf3' })
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200)
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain('maskable')
  expect(await page.locator('link[rel="manifest"]').count()).toBe(1)
  expect((await page.request.get(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href') ?? '')).status()).toBe(200)
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes')
})
