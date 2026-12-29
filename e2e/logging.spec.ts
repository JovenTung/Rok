import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const day = (page: Page, key: string) => page.locator(`[data-day="${key}"]`)
const pick = (page: Page, t: 'gym' | 'upper' | 'lower' | 'jug') => page.locator(`[data-pick="${t}"]`)
const plates = (page: Page) => page.locator('.barbell-plate')
const counts = (page: Page) => page.locator('.counts p')
const month = (page: Page) => page.locator('h1')
const heading = (page: Page) => page.locator('.tray h2')

async function centre(page: Page, selector: string) {
  const b = (await page.locator(selector).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }
}

/** Waits until nothing is moving any more. */
async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

test.describe('logging a day', () => {
  test.beforeEach(({ page }) => open(page, { sample: 'home' }))

  test('one tap logs today, and it is still there after a reload', async ({ page }) => {
    await expect(counts(page)).toHaveText('14 gym days, 5 bouldering')
    await pick(page, 'upper').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper')
    await expect(counts(page)).toHaveText('15 gym days, 5 bouldering')
    await expect(plates(page)).toHaveCount(15)
    await page.reload()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper')
    await expect(plates(page)).toHaveCount(15)
  })

  test('tapping the active type clears it, and the jug leaves the type alone', async ({ page }) => {
    await pick(page, 'upper').click()
    await pick(page, 'upper').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, no gym')
    await expect(counts(page)).toHaveText('14 gym days, 5 bouldering')
    await pick(page, 'lower').click()
    await pick(page, 'jug').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Lower, bouldering')
    await expect(counts(page)).toHaveText('15 gym days, 6 bouldering')
    await pick(page, 'jug').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Lower')
  })

  test('the calendar changes in the same frame as the tap, and saving comes after', async ({ page }) => {
    const seen = await page.evaluate(
      () =>
        new Promise<{ label: string | null; saved: boolean }>((resolve) => {
          ;(document.querySelector('[data-pick="lower"]') as HTMLElement).click()
          requestAnimationFrame(() =>
            resolve({
              label: document.querySelector('[data-day="2026-12-29"]')!.getAttribute('aria-label'),
              saved: (localStorage.getItem('rok.days') ?? '').includes('2026-12-29'),
            }),
          )
        }),
    )
    expect(seen).toEqual({ label: 'Tuesday 29 December, Lower', saved: false })
    await expect.poll(() => page.evaluate(() => localStorage.getItem('rok.days')!.includes('2026-12-29'))).toBe(true)
  })

  test('a tap is saved at once if the app is closed straight after', async ({ page }) => {
    const saved = await page.evaluate(() => {
      ;(document.querySelector('[data-pick="gym"]') as HTMLElement).click()
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      return JSON.parse(localStorage.getItem('rok.days')!).days['2026-12-29']?.gym
    })
    expect(saved).toBe('gym')
  })

  test('quick taps during flights end on the last tap, with everything landed', async ({ page }) => {
    const at = {
      gym: await centre(page, '[data-pick="gym"]'),
      upper: await centre(page, '[data-pick="upper"]'),
      lower: await centre(page, '[data-pick="lower"]'),
      jug: await centre(page, '[data-pick="jug"]'),
    }
    for (const t of ['gym', 'upper', 'lower', 'upper', 'gym'] as const) await page.mouse.click(at[t].x, at[t].y)
    for (let i = 0; i < 5; i++) await page.mouse.click(at.jug.x, at.jug.y)
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Gym, bouldering')
    await expect(plates(page)).toHaveCount(15)
    await settled(page)
    const cell = await centre(page, '[data-day="2026-12-29"]')
    const plate = await centre(page, '[data-day="2026-12-29"] .day-plate')
    const jug = await centre(page, '[data-day="2026-12-29"] .day-jug')
    expect([plate.x, plate.y, plate.w]).toEqual([cell.x, cell.y, 42])
    expect([jug.x - cell.x, jug.y - cell.y, jug.w]).toEqual([13.5, 14, 23])
  })

  test('tapping another day mid-flight logs both days', async ({ page }) => {
    const upper = await centre(page, '[data-pick="upper"]')
    const lower = await centre(page, '[data-pick="lower"]')
    const d27 = await centre(page, '[data-day="2026-12-27"]')
    await page.mouse.click(upper.x, upper.y)
    await page.mouse.click(d27.x, d27.y)
    await page.mouse.click(lower.x, lower.y)
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper')
    await expect(day(page, '2026-12-27')).toHaveAttribute('aria-label', 'Sunday 27 December, Lower')
    await settled(page)
    for (const k of ['2026-12-27', '2026-12-29']) {
      const cell = await centre(page, `[data-day="${k}"]`)
      const plate = await centre(page, `[data-day="${k}"] .day-plate`)
      expect([plate.x, plate.y]).toEqual([cell.x, cell.y])
    }
  })

  test('a past day can be picked and logged, a future day cannot', async ({ page }) => {
    await day(page, '2026-12-05').click()
    await expect(heading(page)).toHaveText('Saturday 5 December')
    await pick(page, 'gym').click()
    await expect(day(page, '2026-12-05')).toHaveAttribute('aria-label', 'Saturday 5 December, Gym')
    // The barbell keeps date order: the 5th's plate comes after the 1st, 2nd and 4th.
    await expect(plates(page).nth(3)).toHaveAttribute('data-k', '2026-12-05')
    await expect(day(page, '2026-12-30')).toBeDisabled()
  })
})

test.describe('changing month', () => {
  test.beforeEach(({ page }) => open(page, { sample: 'home' }))

  test('buttons go back and forward, never past this month', async ({ page }) => {
    await expect(page.getByLabel('Next month')).toBeDisabled()
    await page.getByLabel('Previous month').click()
    await expect(month(page)).toHaveText('November')
    await expect(day(page, '2026-11-01')).toHaveAttribute('aria-pressed', 'true')
    await page.getByLabel('Next month').click()
    await expect(month(page)).toHaveText('December')
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-pressed', 'true')
  })

  test('a sideways swipe on the calendar changes month, and is not a tap', async ({ page }) => {
    const box = (await page.locator('.days').boundingBox())!
    const drag = async (fromX: number, dx: number) => {
      const y = box.y + 20
      await page.mouse.move(fromX, y)
      await page.mouse.down()
      await page.mouse.move(fromX + dx / 2, y + 4, { steps: 3 })
      await page.mouse.move(fromX + dx, y + 6, { steps: 3 })
      await page.mouse.up()
    }
    await drag(box.x + 40, 120)
    await expect(month(page)).toHaveText('November')
    await drag(box.x + 300, -120)
    await expect(month(page)).toHaveText('December')
    await drag(box.x + 300, -120)
    await expect(month(page)).toHaveText('December')
    // A short swipe inside one day still changes month and leaves the 1st selected.
    const d14 = (await day(page, '2026-12-14').boundingBox())!
    await drag(d14.x + 2, 46)
    await expect(month(page)).toHaveText('November')
    await expect(day(page, '2026-11-01')).toHaveAttribute('aria-pressed', 'true')
  })

  test('after midnight, coming back to the app moves today on', async ({ page }) => {
    await expect(day(page, '2026-12-30')).toBeDisabled()
    await page.clock.setFixedTime(new Date('2026-12-30T00:05:00+11:00'))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(day(page, '2026-12-30')).toBeEnabled()
    await expect(day(page, '2026-12-30')).toHaveAttribute('aria-pressed', 'true')
    await expect(heading(page)).toHaveText('Today, Wednesday 30 December')
  })
})

test.describe('motion', () => {
  test('a logged plate starts on its tray slot and flies to the day', async ({ page }) => {
    await open(page, { sample: 'home' })
    const slot = await centre(page, '[data-pick="upper"] [data-fly]')
    const start = await page.evaluate(async () => {
      ;(document.querySelector('[data-pick="upper"]') as HTMLElement).click()
      await new Promise((r) => requestAnimationFrame(r))
      const plate = document.querySelector('[data-day="2026-12-29"] .day-plate') as HTMLElement
      plate.getAnimations()[0].pause()
      plate.getAnimations()[0].currentTime = 0
      const b = plate.getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }
    })
    expect(Math.abs(start.x - slot.x)).toBeLessThan(1)
    expect(Math.abs(start.y - slot.y)).toBeLessThan(1)
    expect(Math.abs(start.w - 64)).toBeLessThan(1)
  })

  test('animations only move transform and opacity', async ({ page }) => {
    await open(page, { sample: 'home' })
    const props = await page.evaluate(async () => {
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      const seen = new Set<string>()
      const collect = () =>
        document.getAnimations().forEach((a) =>
          (a.effect as KeyframeEffect).getKeyframes().forEach((k) => Object.keys(k).forEach((p) => seen.add(p))),
        )
      for (const sel of ['[data-pick="upper"]', '[data-pick="jug"]', '[data-pick="lower"]', '[aria-label="Previous month"]']) {
        ;(document.querySelector(sel) as HTMLElement).click()
        await frame()
        collect()
      }
      return [...seen]
    })
    expect(props).toContain('transform')
    expect(props.filter((p) => !['offset', 'computedOffset', 'easing', 'composite', 'transform', 'opacity'].includes(p))).toEqual([])
  })

  test.describe('with Reduce Motion', () => {
    test.use({ reducedMotion: 'reduce' })
    test('everything jumps to its end state', async ({ page }) => {
      await open(page, { sample: 'home' })
      const moving = await page.evaluate(async () => {
        ;(document.querySelector('[data-pick="upper"]') as HTMLElement).click()
        ;(document.querySelector('[data-pick="jug"]') as HTMLElement).click()
        await new Promise((r) => requestAnimationFrame(r))
        return document.getAnimations().length
      })
      expect(moving).toBe(0)
      const cell = await centre(page, '[data-day="2026-12-29"]')
      const plate = await centre(page, '[data-day="2026-12-29"] .day-plate')
      expect([plate.x, plate.y, plate.w]).toEqual([cell.x, cell.y, 42])
    })
  })
})
