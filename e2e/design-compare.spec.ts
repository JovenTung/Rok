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

/** Opens the plates sheet and waits for it to finish sliding up. */
async function openSheet(page: Page) {
  await page.getByRole('button', { name: 'Edit plates' }).click()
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
  await openSheet(page)
  await compare(page, 'edit-plates.png')
})

test('edit plates, dark, Pull colours open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'ppl' })
  await openSheet(page)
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
