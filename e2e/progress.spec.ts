import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// PRD F8, F9 and PRD-next Part 1: the Progress button opens the Progress screen; with too
// little to chart it says so and Days still opens; and on a wide window the app is one
// centred 480 px column.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const progress = (page: Page) => page.getByRole('region', { name: 'Progress' })
const note = (page: Page) => page.locator('.progress .chart-note')
const big = (page: Page) => page.locator('.progress .chart-big')

async function openProgress(page: Page) {
  await button(page, 'Progress').click()
  await page.locator('.progress[data-open="true"]').waitFor()
  // Let it finish sliding in, so what's measured is where it stays.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

/** Fresh phone: choose the default split and log today as Upper. */
async function freshWithToday(page: Page) {
  await open(page, { sample: 'fresh' })
  await button(page, 'Gym, upper, lower').click()
  await page.locator('[data-pick="upper"]').click()
}

test('pressing Progress opens the Progress screen, with no errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await open(page, { sample: 'home' })
  await button(page, 'Progress').click()
  await expect(progress(page)).toBeVisible()
  await expect(progress(page).getByRole('heading', { name: 'Progress' })).toBeVisible()
  expect(errors).toEqual([])
})

test('no workouts: an empty bar instead of a blank screen, and Days still opens', async ({ page }) => {
  await freshWithToday(page)
  await openProgress(page)
  await expect(progress(page).getByRole('heading', { name: 'Nothing on the bar yet' })).toBeVisible()
  await expect(progress(page).getByText('Log the same lift on two days and its chart starts here.')).toBeVisible()
  await button(page, 'Days').click()
  await expect(page.locator('.progress .chart-name')).toHaveText('Last 6 months')
  await expect(big(page)).toHaveText('1')
  await expect(note(page)).toHaveText('gym days, 0 bouldering')
  // "Log a session" goes back to the calendar.
  await button(page, 'Strength').click()
  await button(page, 'Log a session').click()
  await expect(page.locator('.progress')).toHaveAttribute('data-open', 'false')
})

test('one workout: still too little to chart', async ({ page }) => {
  await freshWithToday(page)
  await page.locator('.tray-cta').click()
  await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: 'Bench press', exact: true }).click()
  await page.locator('.dock-log').click()
  await button(page, 'Back to calendar').click()
  await openProgress(page)
  await expect(progress(page).getByRole('heading', { name: 'Nothing on the bar yet' })).toBeVisible()
})

test.describe('a year of workouts', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, { sample: 'logged' })
    await openProgress(page)
  })

  test('opens on the lift trained most recently, with every lift most improved first', async ({ page }) => {
    await expect(page.locator('.progress .chart-name')).toHaveText('Bench press')
    await expect(big(page)).toHaveText('62.5 kg')
    await expect(note(page)).toHaveText('up 10 kg in 6 months')
    const rows = page.locator('.lift-row')
    expect(await rows.count()).toBeGreaterThan(5)
    const changes = (await page.locator('.lift-row-change').allTextContents()).map((t) => (t === 'Same' ? 0 : parseFloat(t.replace('−', '-'))))
    expect(changes).toEqual([...changes].sort((a, b) => b - a))
    await expect(rows.filter({ hasText: 'Bench press' })).toHaveAttribute('aria-pressed', 'true')
    // Tapping a lift loads it in the chart.
    await rows.filter({ hasText: 'Squat' }).click()
    await expect(page.locator('.progress .chart-name')).toHaveText('Squat')
    await expect(rows.filter({ hasText: 'Squat' })).toHaveAttribute('aria-pressed', 'true')
    // Lower lifts take Lower's red; Upper lifts Upper's blue.
    const stroke = await page.locator('.lift-line path').evaluate((p) => getComputedStyle(p).stroke)
    expect(stroke).toBe('rgb(216, 55, 42)')
  })

  test('dragging across the chart shows that session, and letting go returns to now', async ({ page }) => {
    const box = (await page.locator('.lift-scrub').boundingBox())!
    await page.mouse.move(box.x + 4, box.y + box.height / 2)
    await page.mouse.down()
    await expect(note(page)).toHaveText(/^\d{1,2} (Jun|Jul), \d+ reps?$/)
    await expect(page.locator('.lift-hair')).toHaveCSS('opacity', '1')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
    await expect(note(page)).toHaveText(/^\d{1,2} (Sep|Oct), \d+ reps?$/)
    await page.mouse.up()
    await page.mouse.move(0, 0)
    await expect(note(page)).toHaveText('up 10 kg in 6 months')
    await expect(big(page)).toHaveText('62.5 kg')
  })

  test('the arrow keys reach every session, and a screen reader hears each one', async ({ page }) => {
    const scrub = page.locator('.lift-scrub')
    await scrub.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(note(page)).toHaveText(/^\d{1,2} Dec, \d+ reps?$/)
    await expect(scrub).toHaveAttribute('aria-valuetext', /^[\d.]+ kg on \d{1,2} \w{3}, \d+ reps?$/)
    await page.keyboard.press('Home')
    await expect(note(page)).toHaveText(/^\d{1,2} (Jun|Jul), \d+ reps?$/)
    await scrub.blur()
    await expect(note(page)).toHaveText('up 10 kg in 6 months')
  })

  test('Days: a bar per month, and tapping a month shows that month', async ({ page }) => {
    await button(page, 'Days').click()
    await expect(page.locator('.progress .chart-name')).toHaveText('Last 6 months')
    await expect(big(page)).toHaveText('66')
    await expect(note(page)).toHaveText('gym days, 26 bouldering')
    await expect(page.locator('.days-col')).toHaveCount(6)
    const kinds = page.locator('.kinds li')
    await expect(kinds).toHaveText(['Gym13', 'Upper40', 'Lower13', 'Boulder26'])
    const december = page.getByRole('button', { name: /^December, 15 gym days, \d+ bouldering$/ })
    await december.click()
    await expect(page.locator('.progress .chart-name')).toHaveText('December')
    await expect(big(page)).toHaveText('15')
    await expect(december).toHaveAttribute('aria-pressed', 'true')
    await december.click()
    await expect(page.locator('.progress .chart-name')).toHaveText('Last 6 months')
  })

  test('3M and 1Y change both tabs', async ({ page }) => {
    await button(page, 'Show 3 months').click()
    await expect(note(page)).toHaveText(/ in 3 months$|^same as 3 months ago$/)
    await button(page, 'Days').click()
    await expect(page.locator('.progress .chart-name')).toHaveText('Last 3 months')
    await expect(page.locator('.days-col')).toHaveCount(3)
    await button(page, 'Show a year').click()
    await expect(page.locator('.progress .chart-name')).toHaveText('Last 12 months')
    await expect(page.locator('.days-col')).toHaveCount(12)
    await expect(button(page, 'Show a year')).toHaveAttribute('aria-pressed', 'true')
  })

  test('Back closes it and gives focus back to Progress; so does the browser back', async ({ page }) => {
    await button(page, 'Back to calendar').click()
    await expect(page.locator('.progress')).toHaveAttribute('data-open', 'false')
    await expect(button(page, 'Progress')).toBeFocused()
    await openProgress(page)
    await page.goBack()
    await expect(page.locator('.progress')).toHaveAttribute('data-open', 'false')
    await expect(page.locator('.home')).not.toHaveAttribute('inert')
  })
})

test('shows a set logged since it was last opened', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await openProgress(page)
  await expect(big(page)).toHaveText('62.5 kg')
  await button(page, 'Back to calendar').click()
  await page.locator('.tray-cta').click()
  await page.locator('.workout[data-open="true"]').waitFor()
  await page.locator('.workout-name', { hasText: 'Bench press' }).locator('xpath=ancestor::*[@data-row]').locator('.set').last().click()
  await button(page, '2.5 kilograms more').click()
  await page.locator('.dock-log').click() // Save set: 65 kg
  await button(page, 'Back to calendar').click()
  await openProgress(page)
  await expect(big(page)).toHaveText('65 kg')
})

test('removed plates stay on the Days chart, in grey, under the active ones', async ({ page }) => {
  await open(page, { sample: 'home' })
  await button(page, 'Edit plates').click()
  await button(page, 'Push, pull, legs').click()
  await button(page, 'Done').click()
  await openProgress(page)
  await button(page, 'Days').click()
  // The home sample: 29 December isn't logged.
  await expect(page.locator('.kinds li')).toHaveText(['Push0', 'Pull0', 'Legs0', 'Gym13', 'Upper39', 'Lower13', 'Boulder25'])
  await expect(page.locator('.kinds .kind-plate[data-colour="grey"]')).toHaveCount(3)
  await expect(page.locator('.days-bar [data-colour="grey"]').first()).toHaveCSS('background-color', 'rgb(143, 160, 181)')
})

test('opens full in the frame of the tap', async ({ page }) => {
  await open(page, { sample: 'logged' })
  const loaded = page.waitForResponse((r) => r.url().includes('/src/progress/ProgressScreen'))
  await page.reload()
  await loaded
  await page.waitForTimeout(500)
  const seen = await page.evaluate(
    () =>
      new Promise<{ lifts: number; open: boolean }>((resolve) => {
        document.querySelector<HTMLElement>('.progress-btn')!.click()
        requestAnimationFrame(() =>
          resolve({ lifts: document.querySelectorAll('.lift-row').length, open: !!document.querySelector('.progress[data-open="true"]') }),
        )
      }),
  )
  expect(seen.open).toBe(true)
  expect(seen.lifts).toBeGreaterThan(5)
})

test('moves only transform and opacity, and the line draws itself with clip-path', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await page.waitForTimeout(800)
  const props = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const seen = new Set<string>()
    const collect = () =>
      document.getAnimations().forEach((a) => {
        if (a instanceof CSSTransition && a.transitionProperty === 'visibility') return
        const target = (a.effect as KeyframeEffect).target as Element
        ;(a.effect as KeyframeEffect).getKeyframes().forEach((k) =>
          Object.keys(k).forEach((p) => {
            if (['offset', 'easing', 'composite', 'computedOffset'].includes(p)) return
            seen.add(p === 'clipPath' && target.classList.contains('lift-line') ? 'clip-path on the line' : p)
          }),
        )
      })
    const tap = async (sel: string) => {
      document.querySelector<HTMLElement>(sel)!.click()
      await wait(40)
      collect()
      await wait(700)
    }
    await tap('.progress-btn')
    await tap('.lifts li:nth-child(2) button')
    await tap('.range:nth-child(1)')
    await tap('.tab:nth-child(2)')
    await tap('.progress [aria-label="Back to calendar"]')
    return [...seen].sort()
  })
  expect(props).toContain('transform')
  expect(props).toContain('clip-path on the line')
  expect(props.filter((p) => !['clip-path on the line', 'opacity', 'transform'].includes(p))).toEqual([])
})

test.describe('with Reduce Motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('opens in place, with nothing left moving', async ({ page }) => {
    await open(page, { sample: 'logged' })
    await button(page, 'Progress').click()
    await page.locator('.progress[data-open="true"]').waitFor()
    const state = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(r))
      return {
        x: document.querySelector('.progress')!.getBoundingClientRect().x,
        moving: document.getAnimations().filter((a) => a.playState === 'running').length,
      }
    })
    expect(state).toEqual({ x: 0, moving: 0 })
  })
})

test.describe('on a wide window', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  const inColumn = async (page: Page, selector: string) => {
    const b = (await page.locator(selector).first().boundingBox())!
    expect(b.x, selector).toBeGreaterThanOrEqual(400)
    expect(b.x + b.width, selector).toBeLessThanOrEqual(880)
  }

  test('the app is one centred 480 px column, and everything stays inside it', async ({ page }) => {
    await open(page, { sample: 'logged' })
    expect(await page.locator('#root').boundingBox()).toEqual({ x: 400, y: 0, width: 480, height: 800 })
    await inColumn(page, '.tray')
    await inColumn(page, '.home-header')
    // Same flat colour beside it: no frame, border or shadow.
    const sides = await page.evaluate(() => {
      const root = getComputedStyle(document.getElementById('root')!)
      return { body: getComputedStyle(document.body).backgroundColor, root: root.backgroundColor, border: root.borderTopWidth, shadow: root.boxShadow }
    })
    expect(sides).toEqual({ body: sides.root, root: sides.root, border: '0px', shadow: 'none' })
    // Whatever slides is clipped at the column's edge while it moves.
    expect(await page.locator('#root').evaluate((r) => getComputedStyle(r).overflowX)).toBe('clip')
    const settle = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))

    // A sheet stays in the column, and the dimming covers the whole window.
    await button(page, 'Edit plates').click()
    await page.locator('.sheet[data-open="true"]').waitFor()
    await inColumn(page, '.sheet[data-open="true"]')
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body, '::before').opacity)).toBe('1')
    await button(page, 'Done').click()
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body, '::before').opacity)).toBe('0')

    // Sliding screens too.
    await page.locator('.tray-cta').click()
    await page.locator('.workout[data-open="true"]').waitFor()
    await settle()
    await inColumn(page, '.workout')
    await button(page, 'Back to calendar').click()
    await openProgress(page)
    await inColumn(page, '.progress')
    expect(await page.locator('.lift-line').getAttribute('width')).toBe('440')
  })
})
