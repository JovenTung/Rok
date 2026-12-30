import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { open } from './helpers'

// PRD-next Part 4: the profile, its rows, Delete my training, backup and privacy.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
/** A profile row: its name, then whatever it shows at its right. */
const row = (page: Page, name: string) => page.locator('.profile-row', { has: page.locator('.profile-row-name', { hasText: new RegExp(`^${name}$`) }) })
const profile = (page: Page) => page.getByRole('region', { name: 'Profile' })
const still = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))

async function openProfile(page: Page) {
  await button(page, 'Profile').click()
  await expect(profile(page)).toBeVisible()
  await still(page)
}

test('opens from the person icon, keeps a name on the phone, and Back returns to the calendar', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await openProfile(page)
  await expect(page.locator('.profile-totals')).toHaveText(/^\d+ gym days, \d+ bouldering since January$/)
  await expect(row(page, 'Exercises')).toContainText('16')

  await page.getByLabel('Your name').fill('Sam')
  await page.getByLabel('Your name').press('Enter')
  await expect(page.locator('.profile-plate-letter')).toHaveText('S')
  await page.reload()
  await page.locator('.days').waitFor()
  await expect(profile(page)).toHaveCount(0)
  await openProfile(page)
  await expect(page.getByLabel('Your name')).toHaveValue('Sam')

  // The back button closes it, and focus goes back to the person icon.
  await button(page, 'Back to calendar').click()
  await expect(profile(page)).toBeHidden()
  await expect(button(page, 'Profile')).toBeFocused()
  // So does the browser's back (or Android's back gesture).
  await openProfile(page)
  await page.goBack()
  await expect(profile(page)).toBeHidden()
  expect(new URL(page.url()).pathname).toBe('/')
})

test('Plates opens Your plates over the profile, and Done goes back to it', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await openProfile(page)
  await row(page, 'Plates').click()
  const sheet = page.getByRole('dialog', { name: 'Your plates' })
  await expect(sheet).toBeVisible()
  await button(page, 'Done').click()
  await expect(sheet).toBeHidden()
  await expect(profile(page)).toBeVisible()
  await expect(row(page, 'Plates')).toBeFocused()
})

test('Send feedback writes an email with the version in the subject', async ({ page }) => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  await open(page, { sample: 'logged' })
  await openProfile(page)
  await expect(page.getByRole('link', { name: /^Send feedback/ })).toHaveAttribute(
    'href',
    `mailto:joventung88@gmail.com?subject=${encodeURIComponent(`Rok feedback, version ${version}`)}`,
  )
})

test('Privacy opens at /privacy and Back returns to the profile', async ({ page }) => {
  await open(page, { sample: 'logged' })
  await openProfile(page)
  await row(page, 'Privacy').click()
  const privacy = page.getByRole('region', { name: 'Privacy' })
  await expect(privacy).toContainText('Supabase stores your training in Tokyo')
  await expect(privacy.getByRole('link', { name: 'joventung88@gmail.com' })).toHaveAttribute('href', 'mailto:joventung88@gmail.com')
  expect(new URL(page.url()).pathname).toBe('/privacy')
  await privacy.getByRole('button', { name: 'Back to profile' }).click()
  await expect(privacy).toBeHidden()
  expect(new URL(page.url()).pathname).toBe('/')
  await expect(profile(page)).toBeVisible()
})

test.describe('Delete my training', () => {
  async function openDelete(page: Page) {
    await button(page, 'Delete my training').click()
    const sheet = page.getByRole('dialog', { name: 'Delete your training?' })
    await expect(sheet).toBeVisible()
    return sheet
  }

  test('asks for "delete" first, and Cancel keeps everything', async ({ page }) => {
    await open(page, { sample: 'logged' })
    await openProfile(page)
    const sheet = await openDelete(page)
    const go = sheet.getByRole('button', { name: 'Delete my training' })
    await expect(go).toBeDisabled()
    await sheet.getByPlaceholder('Type delete to confirm').fill('delet')
    await expect(go).toBeDisabled()
    await button(page, 'Cancel').click()
    await expect(sheet).toBeHidden()
    await button(page, 'Back to calendar').click()
    await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
  })

  test('removes every day, workout and exercise, and keeps the theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await open(page, { sample: 'logged' })
    await openProfile(page)
    await page.getByLabel('Your name').fill('Sam')
    await page.getByRole('group', { name: 'Appearance' }).getByRole('button', { name: 'Dark' }).click()
    const sheet = await openDelete(page)
    await sheet.getByPlaceholder('Type delete to confirm').fill(' Delete ')
    // The old page shows the split chooser for a moment before the reload, so wait for the reload.
    const reloaded = page.waitForEvent('load')
    await sheet.getByRole('button', { name: 'Delete my training' }).click()
    await reloaded

    // It starts again like a new phone: the split chooser, nothing logged, still dark.
    await expect(page.getByRole('dialog', { name: /split/i })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
    const left = await page.evaluate(async () => {
      const days = JSON.parse(localStorage.getItem('rok.days') ?? '{}')
      const db = await new Promise<IDBDatabase>((ok) => {
        const r = indexedDB.open('rok')
        r.onsuccess = () => ok(r.result)
      })
      const count = (name: string) =>
        new Promise<number>((ok) => {
          const r = db.transaction(name).objectStore(name).count()
          r.onsuccess = () => ok(r.result)
        })
      const out = { days: Object.keys(days.days ?? {}).length, name: days.settings?.name ?? null, workouts: await count('workouts'), topSets: await count('topSets'), sets: localStorage.getItem('rok.sets') }
      db.close()
      return out
    })
    expect(left).toEqual({ days: 0, name: null, workouts: 0, topSets: 0, sets: expect.not.stringContaining('2026') })
  })
})

test.describe('backup', () => {
  async function openBackup(page: Page) {
    await openProfile(page)
    await row(page, 'Backup').click()
    await expect(page.getByRole('dialog', { name: 'Backup' })).toBeVisible()
  }

  test('Export saves everything to one file, and Import brings it back on a fresh phone', async ({ page }, info) => {
    await open(page, { sample: 'logged' })
    await openBackup(page)
    const download = page.waitForEvent('download')
    await button(page, 'Export file').click()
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
    await openBackup(page)
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Import file').click()
    await (await chooser).setFiles(path)
    const ask = page.getByRole('group', { name: /Replace everything on this phone/ })
    await expect(ask).toContainText(`It has ${Object.values(backup.days.days).filter((d) => (d as { gym: string | null }).gym).length} gym days and ${backup.workouts.length} workouts.`)
    // It starts again from the restored data. The old page shows it for a moment before the reload, so wait for the reload.
    const reloaded = page.waitForEvent('load')
    await button(page, 'Replace').click()
    await reloaded
    await expect(page.locator('[data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, Upper, bouldering')
    await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
    await expect.poll(() => page.locator('.tray-pick[data-pick]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pick')))).toEqual(['gym', 'upper', 'lower', 'jug'])
    await page.locator('.tray-cta').click()
    await expect(page.locator('.workout-row .set')).toHaveCount(5)
    await expect(page.locator('.workout-best')).toHaveText('New best, 62.5 kg')
  })

  test('Import refuses a file that is not a backup, and Cancel changes nothing', async ({ page }) => {
    await open(page, { sample: 'logged' })
    await openBackup(page)
    let chooser = page.waitForEvent('filechooser')
    await button(page, 'Import file').click()
    await (await chooser).setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') })
    await expect(page.locator('.sheet[data-open="true"] .sheet-note')).toHaveText("That file isn't a Rok backup.")

    chooser = page.waitForEvent('filechooser')
    await button(page, 'Import file').click()
    const empty = { app: 'rok', backup: 1, exportedAt: 1, days: { version: 2, types: [], days: {}, settings: {} }, exercises: [], workouts: [] }
    await (await chooser).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(empty)) })
    await expect(page.getByRole('group', { name: /Replace everything/ })).toContainText('It has 0 gym days and 0 workouts.')
    await button(page, 'Cancel').click()
    await button(page, 'Done').click()
    await button(page, 'Back to calendar').click()
    await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
  })
})

test('a crash shows Something went wrong, and Export file still saves everything', async ({ page }, info) => {
  await open(page, { sample: 'logged' })
  await page.evaluate(() => dispatchEvent(new Event('rok:crash')))
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
  const download = page.waitForEvent('download')
  await button(page, 'Export file').click()
  const file = await download
  const path = info.outputPath('crash.json')
  await file.saveAs(path)
  const backup = JSON.parse(readFileSync(path, 'utf8'))
  expect(backup.workouts.find((w: { date: string }) => w.date === '2026-12-29').items.flatMap((i: { sets: unknown[] }) => i.sets)).toHaveLength(5)
  await button(page, 'Reload').click()
  await expect(page.locator('.tray-cta')).toHaveText('2 exercises, 5 sets')
})
