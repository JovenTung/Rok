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
