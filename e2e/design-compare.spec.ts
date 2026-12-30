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

/**
 * Opens the plates sheet and waits for it to finish sliding up. The Backup row (PRD F11)
 * came after the design, so it's photographed on its own and hidden for the comparison.
 */
async function openSheet(page: Page, name: string) {
  await page.getByRole('button', { name: 'Edit plates' }).click()
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(700)
  await page.screenshot({ path: `test-results/screens/${name.replace('.png', '-with-backup.png')}`, animations: 'disabled' })
  await page.addStyleTag({ content: '.backup { display: none }' })
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.waitForTimeout(700)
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
