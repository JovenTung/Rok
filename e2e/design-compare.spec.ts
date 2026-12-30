// Diagnostic, not a gate: diffs the home screen against the design PNGs.
// Run `npm run compare`. Screenshots go to test-results/screens/, diffs to test-results/.
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

async function compare(page: Page, name: string) {
  await page.screenshot({ path: `test-results/screens/${name}`, animations: 'disabled' })
  await expect(page).toHaveScreenshot(name, { maxDiffPixelRatio: 0.02 })
}

test('home, light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await compare(page, 'home.png')
})

test('home, dark, today logged', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'logged' })
  await compare(page, 'home-dark.png')
})

/** Waits until nothing moves. */
async function still(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(700)
}

/** Opens the plates sheet and waits for it to finish sliding up. Backup now lives in the profile. */
async function openSheet(page: Page, _name: string) {
  await page.getByRole('button', { name: 'Edit plates' }).click()
  await still(page)
}

test('choose a split, first open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'fresh' })
  await compare(page, 'choose-split.png')
})

test('edit plates, light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openSheet(page, 'edit-plates.png')
  await compare(page, 'edit-plates.png')
})

test('edit plates, dark, Pull colours open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'ppl' })
  await openSheet(page, 'edit-plates-dark.png')
  await page.getByRole('button', { name: 'Change colour of Pull' }).click()
  await page.waitForTimeout(300)
  await compare(page, 'edit-plates-dark.png')
})

test('home, push pull legs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'ppl' })
  await compare(page, 'home-push-pull-legs.png')
})

test('home, five plates', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'five' })
  await compare(page, 'home-five-plates.png')
})

/** Opens today's workout from the tray and waits for the slide to finish. */
async function openWorkout(page: Page) {
  await page.locator('.tray-cta').click()
  await page.locator('.workout[data-open="true"]').waitFor()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(600)
}

test('workout, light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'logged' })
  await openWorkout(page)
  await compare(page, 'workout.png')
})

test('workout, dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'logged' })
  await openWorkout(page)
  await compare(page, 'workout-dark.png')
})

test('add exercise, light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'logged' })
  await openWorkout(page)
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(700)
  await compare(page, 'add-exercise.png')
})

/** Opens Progress from the calendar and waits for it to slide in and the line to draw. */
async function openProgress(page: Page, tab: 'Strength' | 'Days' = 'Strength') {
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await page.locator('.progress[data-open="true"]').waitFor()
  if (tab === 'Days') await page.getByRole('button', { name: 'Days', exact: true }).click()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(600)
}

// The sample's lift history isn't the prototype's, so the Strength line and the list differ;
// the Days numbers are the prototype's own.
for (const scheme of ['light', 'dark'] as const) {
  const dark = scheme === 'dark' ? '-dark' : ''
  test(`progress, strength, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page, { sample: 'logged' })
    await openProgress(page)
    await compare(page, `progress-strength${dark}.png`)
  })

  test(`progress, days, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page, { sample: 'logged' })
    await openProgress(page, 'Days')
    await compare(page, `progress-days${dark}.png`)
  })
}

test('progress, nothing to chart yet', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'fresh' })
  await page.getByRole('button', { name: 'Gym, upper, lower', exact: true }).click()
  await page.waitForTimeout(700)
  await openProgress(page)
  await compare(page, 'progress-empty.png')
})

// PRD-next Part 4. The sample has no name and there's no account yet, so profile.png and
// profile-dark.png differ where they show a name, an email and Backup's "Just now";
// profile-no-account.png is the one this part matches.
async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.locator('.profile[data-open="true"]').waitFor()
  await still(page)
}
const tap = async (page: Page, name: string | RegExp) => {
  await page.getByRole('button', { name, exact: typeof name === 'string' }).first().click()
  await still(page)
}

test('profile, no account', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await compare(page, 'profile-no-account.png')
})

test('profile, light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await compare(page, 'profile.png')
})

test('profile, dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await page.getByRole('group', { name: 'Appearance' }).getByRole('button', { name: 'Dark' }).click()
  await still(page)
  await compare(page, 'profile-dark.png')
})

test('delete my training', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await tap(page, 'Delete my training')
  await compare(page, 'delete-account.png')
})

test('exercises', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await tap(page, /^Exercises/)
  await compare(page, 'exercises.png')
})

test('one exercise, and editing it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await tap(page, /^Exercises/)
  await tap(page, /^Bench press/)
  await compare(page, 'exercise.png')
  await tap(page, 'Edit exercise')
  await compare(page, 'exercise-edit.png')
})

test('privacy', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await openProfile(page)
  await tap(page, /^Privacy/)
  await compare(page, 'privacy.png')
})

test('page not found', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/no-such-page')
  await page.evaluate(() => document.fonts.ready)
  await compare(page, 'page-not-found.png')
})

test('something went wrong', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, { sample: 'home' })
  await page.evaluate(() => dispatchEvent(new Event('rok:crash')))
  await page.getByRole('heading', { name: 'Something went wrong' }).waitFor()
  await compare(page, 'something-went-wrong.png')
})
