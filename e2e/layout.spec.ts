import { expect, test } from '@playwright/test'
import { open } from './helpers'

const sizes = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]
const months = [
  { at: '2027-02-10T10:00:00+11:00', rows: 4 },
  { at: '2026-12-29T10:00:00+11:00', rows: 5 },
  { at: '2026-11-15T10:00:00+11:00', rows: 6 },
]

for (const size of sizes) {
  for (const { at, rows } of months) {
    test(`${size.width}×${size.height}, ${rows}-row month fits with 44 px days`, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, { at, sample: 'home' })
      const m = await page.evaluate(() => {
        const r = (s: string) => document.querySelector(s)!.getBoundingClientRect()
        const days = [...document.querySelectorAll<HTMLButtonElement>('.day')].map((b) => b.getBoundingClientRect())
        return {
          scroll: document.documentElement.scrollHeight,
          inner: innerHeight,
          minDayH: Math.min(...days.map((d) => d.height)),
          minDayW: Math.min(...days.map((d) => d.width)),
          gridBottom: r('.days').bottom,
          trayTop: r('.tray').top,
          trayBottom: r('.tray').bottom,
          barbell: r('.barbell').height,
          rows: getComputedStyle(document.querySelector('.days')!).getPropertyValue('--rows').trim(),
        }
      })
      expect(m.rows).toBe(String(rows))
      expect(m.scroll).toBeLessThanOrEqual(m.inner)
      expect(m.minDayH).toBeGreaterThanOrEqual(44)
      expect(m.minDayW).toBeGreaterThanOrEqual(44)
      expect(m.gridBottom).toBeLessThanOrEqual(m.trayTop + 0.5)
      expect(m.trayBottom).toBeLessThanOrEqual(m.inner + 0.5)
      expect(m.barbell).toBeGreaterThanOrEqual(40)
    })
  }
}

test('390×844 matches the design positions', async ({ page }) => {
  await open(page, { sample: 'home' })
  const m = await page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect()
    return { gridTop: r('.days').top, trayTop: r('.tray').top, barbell: r('.barbell').height, row: r('.day').height }
  })
  expect(m.barbell).toBe(84)
  expect(m.row).toBe(64)
  expect(Math.round(m.gridTop)).toBe(248)
  expect(Math.round(m.trayTop)).toBe(606)
})

test('375×667, four plates: one row, 44 px targets, small jug, nothing spills', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const types = ['Push', 'Pull', 'Legs', 'Shoulders'].map((name, i) => ({
    id: name.toLowerCase(),
    name,
    colour: ['blue', 'red', 'yellow', 'purple'][i],
    areas: [],
    archived: false,
  }))
  const store = { version: 2, types, days: {}, settings: { theme: 'system', splitChosen: true } }
  await open(page, { seed: { 'rok.days': JSON.stringify(store) } })
  const m = await page.evaluate(() => {
    const picks = [...document.querySelectorAll<HTMLElement>('.tray-pick')].map((e) => e.getBoundingClientRect())
    const long = document.querySelector<HTMLElement>('[data-pick="shoulders"] .tray-name')!
    return {
      count: picks.length,
      tops: new Set(picks.map((r) => Math.round(r.top))).size,
      minWidth: Math.min(...picks.map((r) => r.width)),
      right: Math.max(...picks.map((r) => r.right)),
      fits: long.scrollWidth <= long.clientWidth || getComputedStyle(long).textOverflow === 'ellipsis',
      jug: document.querySelector('[data-pick="jug"] .tray-jug svg')!.getAttribute('width'),
      scroll: document.documentElement.scrollHeight,
    }
  })
  expect(m.count).toBe(5)
  expect(m.tops).toBe(1)
  expect(m.minWidth).toBeGreaterThanOrEqual(44)
  expect(m.right).toBeLessThanOrEqual(375)
  expect(m.fits).toBe(true)
  expect(m.jug).toBe('46')
  expect(m.scroll).toBeLessThanOrEqual(667)
})

test('375×667: the workout keeps its dock and about 340 px for exercises, with 44 px targets', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await open(page, { sample: 'logged' })
  await page.locator('.tray-cta').click()
  await page.locator('.workout[data-open="true"]').waitFor()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const m = await page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect()
    const small = [...document.querySelectorAll<HTMLElement>('.workout-main button')]
      .filter((b) => getComputedStyle(b).visibility === 'visible' && b.getClientRects().length)
      .map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((b) => b.width < 44 || b.height < 44)
    return {
      scroll: document.documentElement.scrollHeight,
      inner: innerHeight,
      list: r('.workout-list').height,
      dockTop: r('.dock').top,
      dockBottom: r('.dock').bottom,
      small,
    }
  })
  expect(m.scroll).toBeLessThanOrEqual(m.inner)
  expect(m.dockBottom).toBeLessThanOrEqual(m.inner + 0.5)
  expect(m.list).toBeGreaterThanOrEqual(330)
  expect(m.small).toEqual([])
})
