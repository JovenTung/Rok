import type { Page } from '@playwright/test'

/** Fix the clock (timers keep running) and open Rok, optionally with the dev sample data. */
export async function open(page: Page, opts: { at?: string; sample?: 'home' | 'logged' } = {}) {
  await page.clock.setFixedTime(new Date(opts.at ?? '2026-12-29T10:00:00+11:00'))
  const q = opts.sample === 'logged' ? '?sample=logged' : opts.sample ? '?sample' : ''
  await page.goto('/' + q)
  await page.locator('.days').waitFor()
  await page.evaluate(() => document.fonts.ready)
}
