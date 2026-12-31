import { expect, test } from '@playwright/test'
import { open, openFront } from './helpers'

test('dark phone: theme is set before the page renders, fonts are self-hosted', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const external: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost')) external.push(r.url())
  })
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      ;(window as unknown as { themeAtLoad: string }).themeAtLoad = document.documentElement.dataset.theme ?? ''
    })
  })
  // A new visitor, so the front page.
  await openFront(page)
  expect(await page.evaluate(() => (window as unknown as { themeAtLoad: string }).themeAtLoad)).toBe('dark')
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(bg).toBe('rgb(21, 27, 39)')
  const fonts = await page.evaluate(() =>
    ['29px Bungee', '700 15px "Space Grotesk"', '16px "Source Sans 3"'].map((f) => document.fonts.check(f)),
  )
  expect(fonts).toEqual([true, true, true])
  expect(external).toEqual([])
})

test('theme follows the phone until overridden, and the override is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  // With days logged, so the first-open split chooser stays away.
  await open(page, { sample: 'home' })
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  expect(await theme()).toBe('light')

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(theme).toBe('dark')

  // Profile, Appearance: Light against a dark phone, then reload: still light.
  const appearance = async (name: string) => {
    if (!(await page.getByRole('region', { name: 'Profile' }).isVisible())) await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await page.getByRole('group', { name: 'Appearance' }).getByRole('button', { name }).click()
  }
  await appearance('Light')
  await expect.poll(theme).toBe('light')
  await page.reload()
  await page.locator('.days').waitFor()
  expect(await theme()).toBe('light')

  // Auto follows the phone again.
  await appearance('Auto')
  await expect.poll(theme).toBe('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(theme).toBe('light')
  await appearance('Dark')
  await expect.poll(theme).toBe('dark')
})
