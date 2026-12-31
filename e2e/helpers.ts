import type { Page } from '@playwright/test'

/** Dev sample data, see src/dev/sample.ts. */
export type Sample = 'home' | 'logged' | 'ppl' | 'five' | 'fresh'

/**
 * Fix the clock (timers keep running) and open Rok, optionally with the dev sample data,
 * or with `seed` written to localStorage before the app's first load (not on reloads).
 */
export async function open(page: Page, opts: { at?: string; sample?: Sample; seed?: Record<string, string>; query?: string } = {}) {
  await prepare(page, opts)
  const q = opts.sample === 'home' ? '?sample' : opts.sample ? `?sample=${opts.sample}` : ''
  await page.goto('/' + q + (opts.query ? (q ? '&' : '?') + opts.query : ''))
  await page.locator('.days').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** Opens the front page (PRD-next Part 5): a new visitor, or anyone with `?welcome`. */
export async function openFront(page: Page, opts: { at?: string; query?: string; seed?: Record<string, string> } = {}) {
  await prepare(page, opts)
  await page.goto('/' + (opts.query ?? ''))
  await page.locator('.front-page').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

async function prepare(page: Page, opts: { at?: string; seed?: Record<string, string> }) {
  await page.clock.setFixedTime(new Date(opts.at ?? '2026-12-29T10:00:00+11:00'))
  if (opts.seed) {
    await page.addInitScript((seed) => {
      if (sessionStorage.getItem('rok.e2e.seeded')) return
      for (const k in seed) localStorage.setItem(k, seed[k])
      sessionStorage.setItem('rok.e2e.seeded', '1')
    }, opts.seed)
  }
}
