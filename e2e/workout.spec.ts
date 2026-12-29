import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Steps 5 and 6: the workout screen, its dock and the Add exercise sheet (PRD F5, F6).
// The "logged" sample is workout.png: Upper on Tue 29 Dec, Bench press 60×8, 62.5×8,
// 62.5×7 and Incline dumbbell press 22.5×10 twice, Lateral raise and Triceps pushdown empty.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const pick = (page: Page, id: string) => page.locator(`[data-pick="${id}"]`)
const day = (page: Page, key: string) => page.locator(`[data-day="${key}"]`)
const cta = (page: Page) => page.locator('.tray-cta')
const screen = (page: Page) => page.locator('.workout[data-open="true"]')
const names = (page: Page) => page.locator('.workout-name').allInnerTexts()
const row = (page: Page, name: string) => page.locator('.workout-row').filter({ has: page.locator('.workout-name', { hasText: name }) })
const sets = (page: Page, name: string) => row(page, name).locator('.set').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
const dockTitle = (page: Page) => page.locator('.dock-title')
const kg = (page: Page) => page.locator('.dock-value').first()
const reps = (page: Page) => page.locator('.dock-value').nth(1)
const logButton = (page: Page) => page.locator('.dock-log')
const picker = (page: Page) => page.getByRole('dialog', { name: 'Add exercise' })
const pickNames = (page: Page) => picker(page).locator('.pick-name').allInnerTexts()

async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
}

async function openWorkout(page: Page) {
  await cta(page).click()
  await expect(screen(page)).toBeVisible()
  await settled(page)
}

async function back(page: Page) {
  await button(page, 'Back to calendar').click()
  await expect(page.locator('.workout[data-open="false"]')).toBeAttached()
}

/** IndexedDB's sets for a day, read straight from the database. */
const savedSets = (page: Page, date: string) =>
  page.evaluate(
    (date) =>
      new Promise<number | null>((resolve, reject) => {
        const req = indexedDB.open('rok')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const get = db.transaction('workouts').objectStore('workouts').get(date)
          get.onsuccess = () => {
            db.close()
            const w = get.result as { items: { sets: unknown[] }[] } | undefined
            resolve(w ? w.items.reduce((n, i) => n + i.sets.length, 0) : null)
          }
        }
      }),
    date,
  )

test.describe('a first workout', () => {
  test('the sheet opens by itself, five quick taps give five sets, and they survive a reload', async ({ page }) => {
    await open(page, { sample: 'fresh' })
    await button(page, 'Push, pull, legs').click()
    await pick(page, 'pull').click()
    await expect(cta(page)).toHaveText('Add sets and reps')
    await openWorkout(page)
    await expect(picker(page)).toBeVisible()
    await expect(dockTitle(page)).toHaveText('Add an exercise first')
    await expect(logButton(page)).toBeDisabled()
    // A new plate with no history lists the exercises that fit it, A to Z.
    const listed = await pickNames(page)
    expect(listed.slice(0, 3)).toEqual(['Ab wheel', 'Barbell row', 'Biceps curl'])
    expect(listed).not.toContain('Squat')

    await picker(page).getByRole('button', { name: 'Lat pulldown' }).click()
    await expect(picker(page)).toBeHidden()
    await expect(dockTitle(page)).toHaveText('Lat pulldown, set 1')
    await expect(kg(page)).toHaveText('20kg')
    await expect(reps(page)).toHaveText('10reps')

    await page.evaluate(() => {
      const b = document.querySelector<HTMLButtonElement>('.dock-log')!
      for (let i = 0; i < 5; i++) b.click()
    })
    expect(await sets(page, 'Lat pulldown')).toHaveLength(5)
    await expect(dockTitle(page)).toHaveText('Lat pulldown, set 6')
    await expect.poll(() => savedSets(page, '2026-12-29')).toBe(5)

    await back(page)
    await expect(cta(page)).toHaveText('1 exercise, 5 sets')
    await page.reload()
    await page.locator('.days').waitFor()
    await expect(cta(page)).toHaveText('1 exercise, 5 sets')
    await openWorkout(page)
    expect(await sets(page, 'Lat pulldown')).toHaveLength(5)
  })
})

test.describe('the logged sample', () => {
  test.beforeEach(({ page }) => open(page, { sample: 'logged' }))

  test('opens where it was left: the last exercise logged, its next set filled in', async ({ page }) => {
    await expect(cta(page)).toHaveText('2 exercises, 5 sets')
    await openWorkout(page)
    expect(await names(page)).toEqual(['Bench press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown'])
    await expect(dockTitle(page)).toHaveText('Incline dumbbell press, set 3')
    await expect(kg(page)).toHaveText('22.5kg')
    await expect(reps(page)).toHaveText('10reps')
    await expect(row(page, 'Incline dumbbell press').locator('.workout-note')).toHaveText('Last 22.5 kg × 10, 9, 9')
    const best = row(page, 'Bench press').locator('.workout-best')
    await expect(best).toHaveText('New best, 62.5 kg')
    await expect(best).toHaveCSS('font-weight', '600')
    // An exercise with no sets yet starts from its first set last time.
    await button(page, 'Next set of Lateral raise').click()
    await expect(dockTitle(page)).toHaveText('Lateral raise, set 1')
    await expect(kg(page)).toHaveText('8kg')
    await expect(reps(page)).toHaveText('15reps')
  })

  test('the next set copies the last; deleting the last set goes back to the one before, and Undo restores it', async ({ page }) => {
    await openWorkout(page)
    await logButton(page).click()
    expect(await sets(page, 'Incline dumbbell press')).toHaveLength(3)
    await expect(dockTitle(page)).toHaveText('Incline dumbbell press, set 4')
    await expect(kg(page)).toHaveText('22.5kg')

    await button(page, 'Bench press set 3, 62.5 kilograms, 7 reps').click()
    await expect(dockTitle(page)).toHaveText('Bench press, set 3')
    await expect(logButton(page)).toHaveText('Save set')
    await button(page, 'Delete').click()
    expect(await sets(page, 'Bench press')).toEqual(['Bench press set 1, 60 kilograms, 8 reps', 'Bench press set 2, 62.5 kilograms, 8 reps'])
    await expect(dockTitle(page)).toHaveText('Bench press, set 3')
    await expect(kg(page)).toHaveText('62.5kg')
    await expect(reps(page)).toHaveText('8reps')
    await expect(page.locator('.dock-undo')).toHaveAttribute('data-on', 'true')
    await expect(page.locator('.dock-undo')).toContainText('Set deleted')
    await page.locator('.dock-undo').getByRole('button', { name: 'Undo' }).click()
    expect(await sets(page, 'Bench press')).toHaveLength(3)
    await expect.poll(() => savedSets(page, '2026-12-29')).toBe(6)
  })

  test('Save set changes a finished set', async ({ page }) => {
    await openWorkout(page)
    await button(page, 'Bench press set 1, 60 kilograms, 8 reps').click()
    await button(page, 'One rep more').click()
    await button(page, 'Save set').click()
    expect((await sets(page, 'Bench press'))[0]).toBe('Bench press set 1, 60 kilograms, 9 reps')
    await expect(logButton(page)).toHaveText('Log set')
  })

  test('holding a stepper keeps stepping', async ({ page }) => {
    await openWorkout(page)
    const plus = await button(page, '2.5 kilograms more').boundingBox()
    await page.mouse.move(plus!.x + plus!.width / 2, plus!.y + plus!.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(1100)
    await page.mouse.up()
    const value = Number((await kg(page).innerText()).replace('kg', ''))
    // One step at once, then every 100 ms after 0.4 s: about eight steps.
    expect(value).toBeGreaterThanOrEqual(22.5 + 2.5 * 4)
    expect(value).toBeLessThanOrEqual(22.5 + 2.5 * 12)
  })

  test('typing a weight: the number pad accepts a comma', async ({ page }) => {
    await openWorkout(page)
    await kg(page).click()
    const field = page.getByRole('textbox', { name: 'Weight in kilograms' })
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('inputmode', 'decimal')
    await field.fill('62,5')
    // A stepper tap straight after typing still uses the typed value.
    await button(page, 'One rep more').click()
    await expect(kg(page)).toHaveText('62.5kg')
    await expect(reps(page)).toHaveText('11reps')
    await reps(page).click()
    await page.getByRole('textbox', { name: 'Reps' }).fill('abc')
    await page.keyboard.press('Enter')
    await expect(reps(page)).toHaveText('11reps')
  })

  test('changing the plate keeps the sets', async ({ page }) => {
    await pick(page, 'lower').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', /Lower/)
    await expect(cta(page)).toHaveText('2 exercises, 5 sets')
    await openWorkout(page)
    await expect(page.locator('.workout-title')).toHaveText('Lower')
    expect(await sets(page, 'Bench press')).toHaveLength(3)
  })

  test('taking the plate off asks first: Keep changes nothing, Clear day deletes the sets', async ({ page }) => {
    await pick(page, 'upper').click()
    const ask = page.getByRole('alertdialog', { name: 'Clear Upper from Tue 29 Dec?' })
    await expect(ask).toBeVisible()
    await expect(ask).toContainText('Its 2 exercises and 5 sets will be deleted.')
    await expect(page.locator('.home')).toHaveAttribute('inert', '')
    await ask.getByRole('button', { name: 'Keep' }).click()
    await expect(ask).toBeHidden()
    await expect(pick(page, 'upper')).toBeFocused()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper, bouldering')
    await expect(cta(page)).toHaveText('2 exercises, 5 sets')

    await pick(page, 'upper').click()
    await page.keyboard.press('Escape')
    await expect(ask).toBeHidden()
    await expect(cta(page)).toHaveText('2 exercises, 5 sets')

    await pick(page, 'upper').click()
    await ask.getByRole('button', { name: 'Clear day' }).click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, no gym, bouldering')
    await expect.poll(() => savedSets(page, '2026-12-29')).toBe(null)
    await page.reload()
    await page.locator('.days').waitFor()
    await pick(page, 'upper').click()
    await expect(cta(page)).toHaveText('Add sets and reps')
  })

  test("Add exercise: the plate's exercises first, search, and Create", async ({ page }) => {
    await openWorkout(page)
    await button(page, 'Add exercise').click()
    await expect(picker(page)).toBeVisible()
    expect(await pickNames(page)).toEqual(['Cable row', 'Chest fly', 'Biceps curl', 'Lat pulldown', 'Face pull'])
    await expect(picker(page).locator('.pick-last').first()).toHaveText('50 kg × 10')

    const search = picker(page).getByRole('textbox', { name: 'Search or type a new exercise' })
    await search.fill('squ')
    expect(await pickNames(page)).toEqual(['Squat', 'Create “Squ”'])
    await search.fill('bench press')
    // Already in this workout, and no duplicate can be made.
    expect(await pickNames(page)).toEqual([])

    await search.fill('  farmer   carry ')
    expect(await pickNames(page)).toEqual(['Create “Farmer carry”'])
    await search.press('Enter')
    await expect(picker(page)).toBeHidden()
    expect((await names(page)).at(-1)).toBe('Farmer carry')
    await expect(dockTitle(page)).toHaveText('Farmer carry, set 1')
    await expect(row(page, 'Farmer carry').locator('.workout-note')).toHaveText('First time')
    await logButton(page).click()
    expect(await sets(page, 'Farmer carry')).toHaveLength(1)
  })

  test('renaming shows everywhere; Remove takes the exercise out and Undo puts it back', async ({ page }) => {
    await openWorkout(page)
    await button(page, 'Lateral raise').click()
    const options = page.getByRole('dialog', { name: 'Lateral raise' })
    await expect(options).toBeVisible()
    await options.getByRole('textbox', { name: 'Exercise name' }).fill('Side raise')
    await options.getByRole('button', { name: 'Done' }).click()
    await expect(options).toBeHidden()
    expect(await names(page)).toEqual(['Bench press', 'Incline dumbbell press', 'Side raise', 'Triceps pushdown'])

    await button(page, 'Side raise').click()
    await page.getByRole('dialog', { name: 'Side raise' }).getByRole('button', { name: 'Remove from workout' }).click()
    expect(await names(page)).toEqual(['Bench press', 'Incline dumbbell press', 'Triceps pushdown'])
    await expect(page.locator('.dock-undo')).toContainText('Side raise removed')
    await page.locator('.dock-undo').getByRole('button', { name: 'Undo' }).click()
    expect(await names(page)).toEqual(['Bench press', 'Incline dumbbell press', 'Side raise', 'Triceps pushdown'])

    // The new name is kept for good.
    await button(page, 'Side raise').click()
    await page.getByRole('dialog', { name: 'Side raise' }).getByRole('button', { name: 'Remove from workout' }).click()
    await button(page, 'Add exercise').click()
    await picker(page).getByRole('textbox').fill('side')
    expect(await pickNames(page)).toEqual(['Side raise', 'Create “Side”'])
  })

  test('holding a name lifts the row, and dropping it saves the new order', async ({ page }) => {
    await openWorkout(page)
    const from = (await button(page, 'Triceps pushdown').boundingBox())!
    const to = (await button(page, 'Bench press').boundingBox())!
    await page.mouse.move(from.x + 20, from.y + from.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(550)
    await expect(row(page, 'Triceps pushdown')).toHaveAttribute('data-lifted', 'true')
    for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + 20, from.y + from.height / 2 + ((to.y - from.y - 10) * i) / 10)
    await page.mouse.up()
    expect(await names(page)).toEqual(['Triceps pushdown', 'Bench press', 'Incline dumbbell press', 'Lateral raise'])
    // The drop isn't also a tap on the name.
    await expect(page.getByRole('dialog', { name: 'Triceps pushdown' })).toBeHidden()
    await settled(page)
    await page.reload()
    await expect(screen(page)).toBeVisible()
    expect(await names(page)).toEqual(['Triceps pushdown', 'Bench press', 'Incline dumbbell press', 'Lateral raise'])
  })

  test('Move up works from the keyboard', async ({ page }) => {
    await openWorkout(page)
    await button(page, 'Incline dumbbell press').focus()
    await page.keyboard.press('Enter')
    const options = page.getByRole('dialog', { name: 'Incline dumbbell press' })
    await expect(options).toBeVisible()
    await options.getByRole('button', { name: 'Move up' }).focus()
    await page.keyboard.press('Enter')
    expect(await names(page)).toEqual(['Incline dumbbell press', 'Bench press', 'Lateral raise', 'Triceps pushdown'])
    await expect(options.getByRole('button', { name: 'Move up' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(options).toBeHidden()
  })

  test('a set logged just before the app is killed is kept, and the workout reopens', async ({ page }) => {
    await openWorkout(page)
    await logButton(page).click()
    await page.reload()
    await expect(screen(page)).toBeVisible()
    expect(await sets(page, 'Incline dumbbell press')).toHaveLength(3)
    // Back still goes to the calendar.
    await back(page)
    await expect(cta(page)).toHaveText('2 exercises, 6 sets')
  })

  test('leaving drops exercises with no sets', async ({ page }) => {
    await openWorkout(page)
    await back(page)
    await openWorkout(page)
    expect(await names(page)).toEqual(['Bench press', 'Incline dumbbell press'])
  })

  test('the browser back button closes the workout', async ({ page }) => {
    await openWorkout(page)
    await page.goBack()
    await expect(page.locator('.workout[data-open="false"]')).toBeAttached()
    await expect(page.locator('.home')).not.toHaveAttribute('inert', '')
    await expect(cta(page)).toBeFocused()
  })

  test('the screen opens full in the frame of the tap', async ({ page }) => {
    // Wait for the workout code to load after the first paint, then for today's workout to be got ready.
    const loaded = page.waitForResponse((r) => r.url().includes('/src/workout/WorkoutScreen'))
    await page.reload()
    await loaded
    await page.waitForTimeout(500)
    const seen = await page.evaluate(
      () =>
        new Promise<{ rows: number; open: boolean }>((resolve) => {
          document.querySelector<HTMLElement>('.tray-cta')!.click()
          requestAnimationFrame(() =>
            resolve({ rows: document.querySelectorAll('.workout-row').length, open: !!document.querySelector('.workout[data-open="true"]') }),
          )
        }),
    )
    expect(seen).toEqual({ rows: 4, open: true })
  })

  test('animations only move transform and opacity', async ({ page }) => {
    const props = await page.evaluate(async () => {
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
      const seen = new Set<string>()
      const collect = () =>
        document.getAnimations().forEach((a) => {
          // A sheet or screen is hidden (visibility) only once it has slid away.
          if (a instanceof CSSTransition && a.transitionProperty === 'visibility') return
          ;(a.effect as KeyframeEffect).getKeyframes().forEach((k) => Object.keys(k).forEach((p) => seen.add(p)))
        })
      await wait(800)
      document.querySelector<HTMLElement>('.tray-cta')!.click()
      await frame()
      collect()
      document.querySelector<HTMLElement>('.dock-log')!.click()
      await frame()
      collect()
      return [...seen]
    })
    expect(props).toContain('transform')
    expect(props.filter((p) => !['offset', 'computedOffset', 'easing', 'composite', 'transform', 'opacity'].includes(p))).toEqual([])
  })
})

test('a workout keeps the day it was opened on, past midnight', async ({ page }) => {
  await open(page, { sample: 'logged', at: '2026-12-29T23:59:00+11:00' })
  await openWorkout(page)
  await page.clock.setFixedTime(new Date('2026-12-30T00:02:00+11:00'))
  await logButton(page).click()
  await expect.poll(() => savedSets(page, '2026-12-29')).toBe(6)
  expect(await savedSets(page, '2026-12-30')).toBe(null)
  await back(page)
  await expect(cta(page)).toHaveText('2 exercises, 6 sets')
})

test.describe('with Reduce Motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('nothing is left moving', async ({ page }) => {
    await open(page, { sample: 'logged' })
    await openWorkout(page)
    const moving = await page.evaluate(async () => {
      document.querySelector<HTMLElement>('.dock-log')!.click()
      await new Promise((r) => requestAnimationFrame(r))
      return document.getAnimations().filter((a) => a.playState === 'running').length
    })
    expect(moving).toBe(0)
  })
})
