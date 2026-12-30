import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Step 10: the iPhone install hint (F10) and backup (F11).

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

test.describe('backup', () => {
  async function openPlates(page: Page) {
    await button(page, 'Edit plates').click()
    await expect(page.getByRole('dialog', { name: 'Your plates' })).toBeVisible()
  }

  test('Export saves everything to one file, and Import brings it back on a fresh phone', async ({ page }, info) => {
    await open(page, { sample: 'logged' })
    await openPlates(page)
    const download = page.waitForEvent('download')
    await button(page, 'Export').click()
    const file = await download
    expect(file.suggestedFilename()).toBe('rok-backup-2026-12-29.json')
    const path = info.outputPath('backup.json')
    await file.saveAs(path)
    const backup = JSON.parse(readFileSync(path, 'utf8'))
    expect(backup).toMatchObject({ app: 'rok', backup: 1 })
    expect(backup.days.types.map((t: { id: string }) => t.id)).toEqual(['gym', 'upper', 'lower'])
    const today = backup.workouts.find((w: { date: string }) => w.date === '2026-12-29')
    expect(today.items.flatMap((i: { sets: unknown[] }) => i.sets)).toHaveLength(5)

    // A phone with nothing on it.
    await open(page, { sample: 'fresh' })
    await button(page, 'Push, pull, legs').click()
    await openPlates(page)
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Import').click()
    await (await chooser).setFiles(path)
    const ask = page.getByRole('group', { name: /Replace everything on this phone/ })
    await expect(ask).toContainText(`It has ${Object.values(backup.days.days).filter((d) => (d as { gym: string | null }).gym).length} gym days and ${backup.workouts.length} workouts.`)
    await button(page, 'Replace').click()
    // It starts again from the restored data.
    await expect(page.locator('[data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper, bouldering')
    await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
    await expect.poll(() => page.locator('.tray-pick[data-pick]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pick')))).toEqual(['gym', 'upper', 'lower', 'jug'])
    await page.locator('.tray-cta').click()
    await expect(page.locator('.workout-row .set')).toHaveCount(5)
    await expect(page.locator('.workout-best')).toHaveText('New best, 62.5 kg')
  })

  test('Import refuses a file that is not a backup, and Cancel changes nothing', async ({ page }) => {
    await open(page, { sample: 'logged' })
    await openPlates(page)
    let chooser = page.waitForEvent('filechooser')
    await button(page, 'Import').click()
    await (await chooser).setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') })
    await expect(page.locator('.backup-note')).toHaveText("That file isn't a Rok backup.")

    chooser = page.waitForEvent('filechooser')
    await button(page, 'Import').click()
    const empty = { app: 'rok', backup: 1, exportedAt: 1, days: { version: 2, types: [], days: {}, settings: {} }, exercises: [], workouts: [] }
    await (await chooser).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(empty)) })
    await expect(page.getByRole('group', { name: /Replace everything/ })).toContainText('It has 0 gym days and 0 workouts.')
    await button(page, 'Cancel').click()
    await button(page, 'Done').click()
    await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
  })
})
