import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// PRD F7 and PRD-next Part 2: Import from Strong, from the profile. The export is made up
// here, in Strong's shape, and handed to the file picker from memory. No real training data.

const HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'
const row = (date: string, workout: string, exercise: string, order: number | string, kg: number | string, reps: number | string, seconds = 0) =>
  `"${date}","${workout}","45m","${exercise}","${order}","${kg}","${reps}","0","${seconds}","","",""`
const STRONG = Buffer.from(
  '﻿' +
    [
      HEAD,
      row('2026-11-02 07:10:00', 'Push Day', 'Bench Press (Barbell)', 1, 40, 8),
      row('2026-11-02 07:10:00', 'Push Day', 'Bench Press (Barbell)', 2, 42.5, 8),
      row('2026-11-02 07:10:00', 'Push Day', 'Bench Press (Barbell)', 'Rest Timer', '', ''),
      row('2026-11-02 07:10:00', 'Push Day', 'Lateral Raise', 1, 8, 15),
      row('2026-11-02 07:10:00', 'Push Day', 'Plank', 1, 0, 0, 60),
      row('2026-11-04 18:30:00', 'Legs', 'Squat (Barbell)', 'W', 20, 10),
      row('2026-11-04 18:30:00', 'Legs', 'Squat (Barbell)', 1, 50, 5),
      row('2026-11-04 18:30:00', 'Legs', 'Squat (Barbell)', 2, 50, 5),
      row('2026-11-06 06:00:00', 'Morning Workout', 'Pull Up', 1, 0, 8),
    ].join('\n') +
    '\n',
)

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Import from Strong' })

async function choose(page: Page, file: { name: string; buffer: Buffer }) {
  await button(page, 'Profile').click()
  await page.locator('.profile-row', { hasText: /^Import from Strong/ }).click()
  await expect(sheet(page)).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Choose file').click()
  await (await chooser).setFiles({ ...file, mimeType: 'text/csv' })
}

async function toCalendar(page: Page) {
  await button(page, 'Done').click()
  await expect(sheet(page)).toBeHidden()
  await button(page, 'Back to calendar').click()
  await expect(page.locator('.home')).not.toHaveAttribute('inert', '')
}

test('shows a preview first, then imports with the chosen plates and per-side weights', async ({ page }) => {
  await open(page, { sample: 'fresh' })
  await button(page, 'Push, pull, legs').click()
  await choose(page, { name: 'strong.csv', buffer: STRONG })

  const s = sheet(page)
  await expect(s).toContainText('3 days and 6 sets, 2 Nov 2026 to 6 Nov 2026.')
  await expect(s).toContainText('3 new exercises will be added.')
  await expect(s).toContainText('1 warm-up set is left out.')
  await expect(s).toContainText('1 set with no reps or a weight below 0 can’t be imported.')
  // Push Day goes to Push by area, Legs by name, and Morning Workout to the first plate.
  const plateOf = (name: string) => s.getByRole('group', { name: new RegExp(`^${name},`) }).locator('[aria-pressed="true"]')
  await expect(plateOf('Push Day')).toHaveText('Push')
  await expect(plateOf('Legs')).toHaveText('Legs')
  await expect(plateOf('Morning Workout')).toHaveText('Push')
  await s.getByRole('group', { name: /^Morning Workout,/ }).getByRole('button', { name: 'Pull' }).click()
  await expect(plateOf('Morning Workout')).toHaveText('Pull')

  // Each barbell lift shows one example both ways.
  const bench = s.getByRole('group', { name: 'Bench Press (Barbell)' })
  await expect(bench.getByRole('button')).toHaveText(['Total, 42.5 kg', 'Per side, 105 kg total'])
  await expect(s.getByRole('group', { name: 'Squat (Barbell)' }).getByRole('button')).toHaveText(['Total, 50 kg', 'Per side, 120 kg total'])
  await bench.getByRole('button', { name: /^Per side/ }).click()

  // Nothing is written before Import.
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rok.days')!).days))).toEqual([])
  await button(page, 'Import 3 days').click()
  await expect(s).toContainText('Imported 3 days.')
  await toCalendar(page)

  await button(page, 'Previous month').click()
  await expect(page.locator('[data-day="2026-11-02"]')).toHaveAttribute('aria-label', 'Monday 2 November, Push')
  await expect(page.locator('[data-day="2026-11-04"]')).toHaveAttribute('aria-label', 'Wednesday 4 November, Legs')
  await expect(page.locator('[data-day="2026-11-06"]')).toHaveAttribute('aria-label', 'Friday 6 November, Pull')
  await page.locator('[data-day="2026-11-02"]').click()
  await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 3 sets')
  await page.locator('.tray-cta').click()
  await expect(page.locator('.workout-row .set').first()).toHaveAttribute('aria-label', 'Bench Press (Barbell) set 1, 100 kilograms, 8 reps')
  await expect(page.locator('.workout-row .set').nth(1)).toHaveAttribute('aria-label', 'Bench Press (Barbell) set 2, 105 kilograms, 8 reps')
})

test('importing again leaves days changed by hand alone', async ({ page }) => {
  await open(page, { sample: 'fresh' })
  await button(page, 'Push, pull, legs').click()
  await choose(page, { name: 'strong.csv', buffer: STRONG })
  await button(page, 'Import 3 days').click()
  await toCalendar(page)

  // Log one more set on 6 November by hand.
  await button(page, 'Previous month').click()
  await page.locator('[data-day="2026-11-06"]').click()
  await page.locator('.tray-cta').click()
  await page.locator('.workout[data-open="true"]').waitFor()
  await page.locator('.workout-row .set').first().waitFor()
  await page.locator('.dock-log').click()
  await expect(page.locator('.workout-row .set')).toHaveCount(2)
  await button(page, 'Back to calendar').click()
  await expect(page.locator('.tray-cta')).toHaveText('1 exercise, 2 sets')

  await choose(page, { name: 'strong.csv', buffer: STRONG })
  await expect(sheet(page)).toContainText('1 day you logged here stays as it is.')
  await button(page, 'Import 2 days').click()
  await expect(sheet(page)).toContainText('Imported 2 days.')
  await toCalendar(page)
  await expect(page.locator('.tray-cta')).toHaveText('1 exercise, 2 sets')
  await page.reload()
  await page.locator('.days').waitFor()
  await button(page, 'Previous month').click()
  await page.locator('[data-day="2026-11-02"]').click()
  await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 3 sets')
})

test('a file that is not a Strong export changes nothing', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await choose(page, { name: 'notes.csv', buffer: Buffer.from('a,b\n1,2\n') })
  await expect(sheet(page).locator('.sheet-note')).toHaveText("That file isn't a Strong export, or it has no sets.")
  await expect(button(page, 'Choose file')).toBeVisible()
})
