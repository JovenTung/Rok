import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// PRD-next Part 4: Exercises and one exercise, from the profile.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const exRow = (page: Page, name: string) => page.locator('.ex-row', { has: page.locator('.ex-row-name', { hasText: new RegExp(`^${name}$`) }) })
const still = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))

async function openExercises(page: Page) {
  await open(page, { sample: 'logged' })
  await button(page, 'Profile').click()
  await page.locator('.profile-row', { hasText: /^Exercises/ }).click()
  await expect(region(page, 'Exercises')).toBeVisible()
  await still(page)
}

async function openExercise(page: Page, name: string) {
  await exRow(page, name).click()
  await expect(region(page, name)).toBeVisible()
  await still(page)
}

/** Every workout item and top set in IndexedDB for an exercise. */
function stored(page: Page, id: string) {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('rok')
      r.onsuccess = () => ok(r.result)
    })
    const all = <T,>(name: string) =>
      new Promise<T[]>((ok) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => ok(r.result as T[])
      })
    const workouts = await all<{ items: { exerciseId: string; sets: unknown[] }[] }>('workouts')
    const tops = await all<{ exerciseId: string }>('topSets')
    const exercise = (await all<{ id: string; deleted?: boolean }>('exercises')).find((e) => e.id === id)
    db.close()
    return {
      sets: workouts.flatMap((w) => w.items.filter((i) => i.exerciseId === id)).reduce((n, i) => n + i.sets.length, 0),
      tops: tops.filter((t) => t.exerciseId === id).length,
      deleted: !!exercise?.deleted,
    }
  }, id)
}

test('the list shows each top set, search filters it, and a new name makes an exercise', async ({ page }) => {
  await openExercises(page)
  await expect(exRow(page, 'Bench press')).toContainText('62.5 kg × 8')
  await expect(page.locator('.ex-row')).toHaveCount(16)

  await page.getByLabel('Search exercises').fill('PRESS')
  await expect(page.locator('.ex-row-name')).toHaveText(['Incline dumbbell press', 'Bench press', 'Leg press', 'Create “PRESS”'])

  await page.getByLabel('Search exercises').fill('Zercher squat')
  await button(page, 'Create “Zercher squat”').click()
  await expect(region(page, 'Zercher squat')).toBeVisible()
  await expect(page.locator('.exercise .ex-best')).toHaveText('No sets yet')
  await expect(page.locator('.exercise .ex-chart')).toHaveCount(0)
  await button(page, 'Back to exercises').click()
  await expect(exRow(page, 'Zercher squat')).toBeVisible()
  await expect(page.getByLabel('Search exercises')).toHaveValue('')
  await button(page, 'Back to profile').click()
  await expect(page.locator('.profile-row', { hasText: /^Exercises/ })).toContainText('17')
})

test('an exercise shows its heaviest set and its sessions, 20 at a time', async ({ page }) => {
  await openExercises(page)
  await openExercise(page, 'Bench press')
  await expect(page.locator('.exercise .ex-best')).toHaveText('62.5 kg')
  await expect(page.locator('.exercise .ex-head')).toContainText('8 reps, 29 December')
  const sessions = page.locator('.exercise .ex-session')
  await expect(sessions.first()).toHaveAttribute('aria-label', 'Tuesday 29 December: 8 reps at 60 kilograms, 8 reps at 62.5 kilograms, 7 reps at 62.5 kilograms')
  await expect(sessions).toHaveCount(20)
  await sessions.last().scrollIntoViewIfNeeded()
  await page.locator('.exercise .ex-end').scrollIntoViewIfNeeded()
  await expect.poll(() => sessions.count()).toBeGreaterThan(20)
})

test('Chart opens Progress on the lift, and a session opens its workout, both over the exercise', async ({ page }) => {
  await openExercises(page)
  await openExercise(page, 'Squat')
  await page.locator('.exercise .ex-chart').click()
  const progress = page.locator('.progress[data-open="true"]')
  await expect(progress).toBeVisible()
  await expect(progress).toContainText('Squat')
  await expect(page.locator('.exercise')).toHaveAttribute('inert', '')
  await progress.getByRole('button', { name: 'Back to the exercise' }).click()
  await expect(progress).toHaveCount(0)
  await expect(region(page, 'Squat')).toBeVisible()

  await page.locator('.exercise .ex-session').nth(1).click()
  const workout = page.locator('.workout[data-open="true"]')
  await expect(workout).toBeVisible()
  await expect(workout.locator('.workout-row', { hasText: 'Squat' })).toBeVisible()
  await workout.getByRole('button', { name: 'Back to the exercise' }).click()
  await expect(workout).toHaveCount(0)
  await expect(region(page, 'Squat')).toBeVisible()
  expect(await page.evaluate(() => (history.state as { rok?: string; depth?: number } | null)?.depth)).toBe(3)
})

test('edit: the weight step and what it trains are kept, and a new name shows everywhere', async ({ page }) => {
  await openExercises(page)
  await openExercise(page, 'Bench press')
  await button(page, 'Edit exercise').click()
  const sheet = page.getByRole('dialog', { name: 'Edit exercise' })
  await sheet.getByRole('button', { name: '5 kg', exact: true }).click()
  await sheet.getByRole('button', { name: 'Pull', exact: true }).click()
  await expect(sheet.getByRole('button', { name: '5 kg', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.getByRole('button', { name: 'Pull', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.getByRole('button', { name: 'Push', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await sheet.getByLabel('Exercise name').fill('Flat bench')
  await button(page, 'Done').click()
  await expect(sheet).toBeHidden()
  await expect(region(page, 'Flat bench')).toBeVisible()
  await button(page, 'Back to exercises').click()
  await expect(exRow(page, 'Flat bench')).toBeVisible()
  await expect(exRow(page, 'Bench press')).toHaveCount(0)

  // Still there after a reload, and in today's workout.
  await page.reload()
  await page.locator('.days').waitFor()
  await page.locator('.tray-cta').click()
  await expect(page.locator('.workout-row', { hasText: 'Flat bench' })).toBeVisible()
  await button(page, 'Back to calendar').click()
  await button(page, 'Profile').click()
  await page.locator('.profile-row', { hasText: /^Exercises/ }).click()
  await openExercise(page, 'Flat bench')
  await button(page, 'Edit exercise').click()
  await expect(sheet.getByRole('button', { name: '5 kg', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.getByRole('button', { name: 'Pull', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('a name another exercise has asks first; Keep apart changes nothing, Combine moves every session', async ({ page }) => {
  await openExercises(page)
  const before = { triceps: await stored(page, 'triceps-pushdown'), lateral: await stored(page, 'lateral-raise') }
  expect(before.triceps.sets).toBeGreaterThan(0)
  await openExercise(page, 'Triceps pushdown')
  await button(page, 'Edit exercise').click()
  const sheet = page.getByRole('dialog', { name: 'Edit exercise' })
  const name = sheet.getByLabel('Exercise name')

  // Done straight after typing: the sheet stays open and asks.
  await name.fill('lateral raise')
  await button(page, 'Done').click()
  const ask = sheet.getByRole('group', { name: /Lateral raise already exists/ })
  await expect(ask).toContainText('Every session of Triceps pushdown moves to Lateral raise.')
  await expect(sheet).toBeVisible()
  await button(page, 'Keep apart').click()
  await expect(name).toHaveValue('Triceps pushdown')
  expect(await stored(page, 'triceps-pushdown')).toEqual(before.triceps)

  await name.fill('Lateral raise')
  await name.press('Enter')
  await button(page, 'Combine').click()
  await expect(sheet).toBeHidden()
  await expect(region(page, 'Lateral raise')).toBeVisible()
  const after = { triceps: await stored(page, 'triceps-pushdown'), lateral: await stored(page, 'lateral-raise') }
  expect(after.triceps).toEqual({ sets: 0, tops: 0, deleted: true })
  expect(after.lateral.sets).toBe(before.lateral.sets + before.triceps.sets)
  await button(page, 'Back to exercises').click()
  await expect(exRow(page, 'Triceps pushdown')).toHaveCount(0)
})

test('Delete takes it off the lists, Undo brings it back, and its sets stay', async ({ page }) => {
  await openExercises(page)
  const sets = (await stored(page, 'face-pull')).sets
  await openExercise(page, 'Face pull')
  await button(page, 'Edit exercise').click()
  await button(page, 'Delete exercise').click()
  await expect(region(page, 'Exercises')).toBeVisible()
  await expect(exRow(page, 'Face pull')).toHaveCount(0)
  await page.locator('.ex-undo').getByRole('button', { name: 'Undo' }).click()
  await expect(exRow(page, 'Face pull')).toBeVisible()

  await openExercise(page, 'Face pull')
  await button(page, 'Edit exercise').click()
  await button(page, 'Delete exercise').click()
  await expect(exRow(page, 'Face pull')).toHaveCount(0)
  expect(await stored(page, 'face-pull')).toMatchObject({ sets, deleted: true })
  await button(page, 'Back to profile').click()
  await expect(page.locator('.profile-row', { hasText: /^Exercises/ })).toContainText('15')
})
