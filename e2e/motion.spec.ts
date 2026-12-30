import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Step 9, the motion pass (PRD §4 Motion): every moment moves transform and opacity only,
// nothing blocks a tap, and with Reduce Motion everything jumps to its end state.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

/** Runs each step, then lists every animated property seen in the frame after it. */
async function propsDuring(page: Page, steps: string[]) {
  return page.evaluate(async (steps) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const seen = new Set<string>()
    for (const sel of steps) {
      if (sel.startsWith('wait:')) {
        await wait(Number(sel.slice(5)))
        continue
      }
      document.querySelector<HTMLElement>(sel)!.click()
      await frame()
      for (const a of document.getAnimations()) {
        // A sheet or screen is hidden (visibility) only once it has slid away: a switch, not motion.
        if (a instanceof CSSTransition && a.transitionProperty === 'visibility') continue
        for (const k of (a.effect as KeyframeEffect).getKeyframes()) for (const p of Object.keys(k)) seen.add(p)
      }
    }
    return [...seen].filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p))
  }, steps)
}

const EVERY_MOMENT = [
  '[data-pick="upper"]', // log a day: plate flies, barbell gains a plate
  '[data-pick="jug"]', // bouldering on a gym day: jug shrinks to the edge
  '[aria-label="Previous month"]', // change month
  '[aria-label="Next month"]',
  '[aria-label="Edit plates"]', // plates sheet up, home dims
  '[aria-label="Remove Lower"]', // Undo rises
  '.sheet[data-open="true"] .sheet-done', // sheet down
  'wait:700',
  '.tray-cta', // workout slides in, home moves back
  'wait:700',
  '.workout-add', // Add exercise sheet
  'wait:700',
  '.pick-row', // pick one
  '.dock-log', // set spins in, dashed plate shifts along
  '[aria-label="Back to calendar"]', // workout slides away
  'wait:700',
  '.profile-btn', // profile slides in
  'wait:700',
  '.profile-row:nth-child(2)', // Exercises slides over it
  'wait:700',
  '.ex-row', // one exercise
  'wait:700',
  '.exercise [aria-label="Edit exercise"]', // edit sheet
  'wait:700',
  '.sheet[data-open="true"] .sheet-done',
  'wait:700',
  '.exercise [aria-label="Back to exercises"]', // and back down the stack
  '.exercises [aria-label="Back to profile"]',
  '.profile [aria-label="Back to calendar"]',
]

test('every moment moves transform and opacity only', async ({ page }) => {
  await open(page, { sample: 'home' })
  await page.waitForTimeout(800)
  const props = await propsDuring(page, EVERY_MOMENT)
  expect(props.sort()).toEqual(['opacity', 'transform'])
})

test('a screen sliding away lets taps through to the one behind', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await page.locator('.tray-cta').click()
  await page.locator('.workout[data-open="true"]').waitFor()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  // Leave, and change month while the workout is still sliding out.
  const month = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[aria-label="Back to calendar"]')!.click()
    await new Promise((r) => setTimeout(r, 30))
    const moving = document.getAnimations().some((a) => a.playState === 'running')
    document.querySelector<HTMLElement>('[aria-label="Previous month"]')!.click()
    await new Promise((r) => requestAnimationFrame(r))
    return { moving, title: document.querySelector('h1')!.textContent }
  })
  expect(month).toEqual({ moving: true, title: 'November' })
})

test.describe('with Reduce Motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('every screen and sheet jumps to its end state', async ({ page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { viewTransitions: number }).viewTransitions = 0
      const start = document.startViewTransition?.bind(document)
      if (start)
        document.startViewTransition = (cb?: ViewTransitionUpdateCallback) => {
          ;(window as unknown as { viewTransitions: number }).viewTransitions++
          return start(cb)
        }
    })
    await open(page, { sample: 'home' })
    const moving = await page.evaluate(async (steps) => {
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      const out: string[] = []
      for (const sel of steps) {
        if (sel.startsWith('wait:')) continue
        // A screen that loads when first opened (its code and data) can take a few frames to
        // appear. There's no slide to wait for, so wait only for it to be there.
        let el = document.querySelector<HTMLElement>(sel)
        for (let i = 0; i < 240 && !el; i++) {
          await frame()
          el = document.querySelector<HTMLElement>(sel)
        }
        el!.click()
        await frame()
        if (document.getAnimations().some((a) => a.playState === 'running')) out.push(sel)
      }
      document.querySelector<HTMLElement>('.profile-btn')!.click()
      for (let i = 0; i < 60 && !document.querySelector('.profile .segment'); i++) await frame()
      const dark = [...document.querySelectorAll<HTMLElement>('.profile .segment')].find((b) => b.textContent === 'Dark')!
      dark.click()
      await frame()
      if (document.getAnimations().some((a) => a.playState === 'running')) out.push('theme')
      history.back()
      await new Promise((r) => setTimeout(r, 100))
      return out
    }, EVERY_MOMENT)
    expect(moving).toEqual([])
    expect(await page.evaluate(() => (window as unknown as { viewTransitions: number }).viewTransitions)).toBe(0)

    // Opened and closed things are where they end up, straight away.
    await page.locator('.tray-cta').click()
    await page.locator('.workout[data-open="true"]').waitFor()
    expect((await page.locator('.workout').boundingBox())!.x).toBe(0)
    await button(page, 'Add exercise').click()
    const sheet = (await page.getByRole('dialog', { name: 'Add exercise' }).boundingBox())!
    expect(sheet.y + sheet.height).toBe(844)
  })
})
