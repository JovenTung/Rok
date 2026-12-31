import { expect, test, type Page } from '@playwright/test'
import { openFront } from './helpers'

// Runs against the production build (playwright.config.ts), which has the service worker.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

/** The service worker has installed and precached everything. */
const offlineReady = (page: Page) => page.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active))

test('works offline after the first visit: days, sets and a renamed plate are all there (PRD §8)', async ({ page, context }) => {
  // A new visitor: the front page first (PRD-next Part 5).
  await openFront(page)
  await button(page, 'Start using Rok').click()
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

  // So do the screens that load only when opened: Profile, Exercises, one exercise,
  // Import from Strong, Delete and Privacy.
  await button(page, 'Back to calendar').click()
  await button(page, 'Profile').click()
  await expect(page.getByRole('region', { name: 'Profile' })).toBeVisible()
  await page.locator('.profile-row', { hasText: /^Exercises/ }).click()
  await page.locator('.ex-row', { hasText: 'Lat pulldown' }).click()
  await expect(page.getByRole('region', { name: 'Lat pulldown' })).toBeVisible()
  await button(page, 'Back to exercises').click()
  await button(page, 'Back to profile').click()
  for (const [name, dialog] of [
    ['Import from Strong', 'Import from Strong'],
    ['Delete my training', 'Delete your training?'],
  ]) {
    await page.locator('.profile-row, .profile-quiet', { hasText: new RegExp(`^${name}`) }).click()
    await expect(page.getByRole('dialog', { name: dialog })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: dialog })).toBeHidden()
  }
  await page.locator('.profile-row', { hasText: /^Privacy/ }).click()
  await expect(page.getByRole('region', { name: 'Privacy' })).toContainText('Tokyo')
})

test('/privacy opens on its own without saving anything, and an unknown page is a 404', async ({ page }) => {
  const res = await page.goto('/privacy')
  expect(res?.status()).toBe(200)
  await expect(page.getByText('Everything stays on your phone unless you sign in.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'joventung88@gmail.com' })).toBeVisible()
  const kept = await page.evaluate(async () => ({ keys: Object.keys(localStorage), dbs: (await indexedDB.databases()).map((d) => d.name) }))
  expect(kept).toEqual({ keys: [], dbs: [] })
  await button(page, 'Open my calendar').click()
  // A new visitor, so the front page first (PRD-next Part 5).
  await expect(page.locator('.front-page')).toBeVisible()

  const missing = await page.request.get('/no-such-page')
  expect(missing.status()).toBe(404)
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: 'This page doesn’t exist' })).toBeVisible()
  await button(page, 'Open my calendar').click()
  // A new visitor, so the front page first (PRD-next Part 5).
  await expect(page.locator('.front-page')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
})

test('the front page opens offline too, from its own cached code', async ({ page, context }) => {
  await openFront(page)
  expect(await offlineReady(page)).toBe(true)
  await context.setOffline(true)
  await page.goto('/?welcome')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Load the bar every time you train.')
  await page.getByRole('button', { name: 'Gym', exact: true }).click()
  await expect(page.locator('.front-count')).toHaveText('3 gym days, 1 bouldering')
})

test('installs: manifest, icons and Home Screen tags', async ({ page }) => {
  await openFront(page)
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'Rok', short_name: 'Rok', display: 'standalone', start_url: '/', theme_color: '#e6ecf3' })
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200)
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain('maskable')
  expect(await page.locator('link[rel="manifest"]').count()).toBe(1)
  expect((await page.request.get(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href') ?? '')).status()).toBe(200)
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes')
})

test('link preview: Open Graph and Twitter tags, and the image is served but not cached offline', async ({ page }) => {
  await openFront(page)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Rok, a gym and bouldering calendar')
  const description = 'Log your sets and reps, mark your climbing days, and see your lifts go up.'
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', description)
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', description)
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
  // Apps that draw the preview need full addresses.
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://rok-tau.vercel.app/')
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://rok-tau.vercel.app/link-preview.png')
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200')
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630')
  const image = await page.request.get('/link-preview.png')
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toBe('image/png')
  expect(await offlineReady(page)).toBe(true)
  const cached = await page.evaluate(async () => {
    const names = await caches.keys()
    const urls = (await Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url)))).flat()
    return { preview: urls.some((u) => u.includes('link-preview')), front: urls.some((u) => /FrontPage-[\w-]+\.js/.test(u)) }
  })
  expect(cached).toEqual({ preview: false, front: true })
})
