import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Step 10: the iPhone install hint (F10). Backup (F11) is in profile.spec.ts.

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const hint = (page: Page) => page.getByRole('dialog', { name: 'Add Rok to your Home Screen' })

test.describe('install hint on an iPhone', () => {
  test.use({ userAgent: IPHONE })

  test('shows once, after the split chooser, and never again', async ({ page }) => {
    await open(page, { sample: 'fresh' })
    await expect(page.getByRole('dialog', { name: 'How do you split your training?' })).toBeVisible()
    await expect(hint(page)).toBeHidden()
    await button(page, 'Push, pull, legs').click()
    await expect(hint(page)).toBeVisible()
    await expect(hint(page)).toContainText('Tap Share, then Add to Home Screen.')
    await expect(page.locator('.home')).toHaveAttribute('inert', '')
    await hint(page).getByRole('button', { name: 'OK' }).click()
    await expect(hint(page)).toBeHidden()
    await expect(page.locator('.home')).not.toHaveAttribute('inert', '')
    await page.reload()
    await page.locator('.days').waitFor()
    await page.waitForTimeout(300)
    await expect(hint(page)).toBeHidden()
  })

  test('never shows in the installed app', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
    await open(page, { sample: 'home' })
    await page.waitForTimeout(300)
    await expect(hint(page)).toBeHidden()
  })
})

test('no install hint away from an iPhone', async ({ page }) => {
  await open(page, { sample: 'fresh' })
  await button(page, 'Push, pull, legs').click()
  await page.waitForTimeout(300)
  await expect(hint(page)).toBeHidden()
})
