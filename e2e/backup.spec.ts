import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { FakeSupabase } from './fakeSupabase'
import { open, openFront } from './helpers'

// Online backup (PRD-next Part 6) in a real browser, against the fake Supabase in
// fakeSupabase.ts: signing in with a code, the first-sign-in merge, the profile, signing
// out, deleting the account, another account's training, and two phones.

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const chooser = (page: Page) => page.getByRole('dialog', { name: 'How do you split your training?' })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Backup' })
const day = (page: Page, key: string) => page.locator(`[data-day="${key}"]`)
const backupRow = (page: Page) => page.locator('.profile-row').filter({ hasText: 'Backup' })

const UPPER_LOWER = [
  { id: 'upper', name: 'Upper', colour: 'blue', areas: ['push', 'pull'], archived: false },
  { id: 'lower', name: 'Lower', colour: 'red', areas: ['legs', 'core'], archived: false },
]

async function signIn(page: Page, email: string, code = '123456') {
  const s = sheet(page)
  await expect(s).toBeVisible()
  await s.getByLabel('Email address').fill(email)
  await s.getByRole('button', { name: 'Email me a code' }).click()
  await expect(s).toContainText(`Enter the 6-digit code sent to ${email}.`)
  // The sixth digit signs in by itself.
  await s.getByLabel('6-digit code').fill(code)
}

async function openProfile(page: Page) {
  await button(page, 'Profile').click()
  await page.locator('.profile[data-open="true"]').waitFor()
}

test("signing in from the split chooser brings the account's plates and days over", async ({ page }) => {
  const sb = new FakeSupabase()
  sb.seed('me@example.com', {
    plates: [{ types: UPPER_LOWER, updated_at: '2026-12-20T00:00:00.000Z' }],
    days: [{ date: '2026-12-22', gym: 'upper', boulder: true, source: 'manual', updated_at: '2026-12-22T09:00:00.000Z' }],
  })
  await sb.attach(page)
  await open(page, { sample: 'fresh' })
  await button(page, 'I already use Rok').click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await expect(sheet(page)).toContainText('me@example.com')
  await expect(chooser(page)).toBeHidden()
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(day(page, '2026-12-22')).toHaveAttribute('aria-label', /Upper, bouldering$/)
  expect(sb.codes).toEqual(['me@example.com'])
})

test('Export straight after signing in saves the training that just arrived', async ({ page }, info) => {
  const sb = new FakeSupabase()
  sb.seed('me@example.com', {
    plates: [{ types: UPPER_LOWER, updated_at: '2026-12-20T00:00:00.000Z' }],
    days: [{ date: '2026-12-22', gym: 'upper', boulder: false, source: 'manual', updated_at: '2026-12-22T09:00:00.000Z' }],
    workouts: [{ date: '2026-12-22', items: [{ exerciseId: 'bench-press', sets: [{ id: 'w1', kg: 60, reps: 8, at: 1766394000000 }] }], updated_at: '2026-12-22T09:00:00.000Z' }],
  })
  await sb.attach(page)
  await open(page, { sample: 'fresh' })
  await button(page, 'I already use Rok').click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  const download = page.waitForEvent('download')
  await sheet(page).getByRole('button', { name: 'Export file' }).click()
  const path = info.outputPath('backup.json')
  await (await download).saveAs(path)
  const backup = JSON.parse(readFileSync(path, 'utf8'))
  expect(backup.days.days['2026-12-22']).toMatchObject({ gym: 'upper' })
  expect(backup.workouts.map((w: { date: string }) => w.date)).toEqual(['2026-12-22'])
})

test('a wrong code says so, and a new code can be sent only after a minute', async ({ page }) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await open(page, { sample: 'fresh' })
  await button(page, 'I already use Rok').click()
  await signIn(page, 'me@example.com', '000000')
  await expect(sheet(page)).toContainText("That code didn't work. Check it or send a new one.")
  await expect(sheet(page).getByRole('button', { name: 'Send a new code' })).toBeDisabled()
  await sheet(page).getByRole('button', { name: 'Change email' }).click()
  await expect(sheet(page).getByLabel('Email address')).toHaveValue('me@example.com')
})

test('without a connection, sending the code says so', async ({ page }) => {
  const sb = new FakeSupabase()
  sb.offline = true
  await sb.attach(page)
  await open(page, { sample: 'fresh' })
  await button(page, 'I already use Rok').click()
  const s = sheet(page)
  await s.getByLabel('Email address').fill('me@example.com')
  await s.getByRole('button', { name: 'Email me a code' }).click()
  await expect(s).toContainText("Couldn't send the code. Check your connection and try again.")
})

test('from the profile: sign in, see the email and when it backed up, then sign out keeping the training', async ({ page }) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await open(page, { sample: 'home' })
  const days = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rok.days')!).days).length)
  await openProfile(page)
  await expect(backupRow(page)).toContainText('Off')
  await expect(page.locator('.profile-where')).toHaveText('Saved on this phone only')
  await backupRow(page).click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.profile-where')).toHaveText('me@example.com')
  await expect(backupRow(page)).toContainText('Just now')
  await expect.poll(() => sb.table('me@example.com', 'days').length).toBe(days)

  await button(page, 'Sign out').click()
  await expect(page.locator('.profile-where')).toHaveText('Saved on this phone only')
  await expect(backupRow(page)).toContainText('Off')
  await expect(button(page, 'Delete my training')).toBeVisible()
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rok.days')!).days).length)).toBe(days)
  expect(await page.evaluate(() => localStorage.getItem('rok.auth'))).toBeNull()
})

test('deleting the account, also from this phone, removes it online and starts again', async ({ page }) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await open(page, { sample: 'home' })
  await openProfile(page)
  await backupRow(page).click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await sheet(page).getByRole('button', { name: 'Done' }).click()

  await button(page, 'Delete account').click()
  const del = page.getByRole('dialog', { name: 'Delete your account?' })
  await expect(del).toContainText("Your email, name and training are removed from Rok online straight away. This can't be undone.")
  const go = del.getByRole('button', { name: 'Delete account' })
  await expect(go).toBeDisabled()
  await del.getByRole('switch', { name: 'Also delete it from this phone' }).click()
  await expect(del.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await del.getByLabel('Type delete to confirm').fill('DELETE')
  await go.click()
  await expect(chooser(page)).toBeVisible()
  expect(sb.users.has('me@example.com')).toBe(false)
  expect(await page.evaluate(() => localStorage.getItem('rok.auth'))).toBeNull()
})

test("Delete account's Export file first saves what a sync brought in while it was open", async ({ page }, info) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await open(page, { sample: 'home' })
  await openProfile(page)
  await backupRow(page).click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await sheet(page).getByRole('button', { name: 'Done' }).click()

  await button(page, 'Delete account').click()
  const del = page.getByRole('dialog', { name: 'Delete your account?' })
  await expect(del).toBeVisible()
  // Another phone logs a day; the connection coming back syncs it in.
  sb.seed('me@example.com', { days: [{ date: '2026-12-27', gym: 'upper', boulder: false, source: 'manual', updated_at: '2026-12-29T08:00:00.000Z' }] })
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(() => page.evaluate(() => '2026-12-27' in JSON.parse(localStorage.getItem('rok.days')!).days)).toBe(true)
  const download = page.waitForEvent('download')
  await del.getByRole('button', { name: 'Export file' }).click()
  const path = info.outputPath('backup.json')
  await (await download).saveAs(path)
  expect(JSON.parse(readFileSync(path, 'utf8')).days.days['2026-12-27']).toMatchObject({ gym: 'upper' })
})

test('deleting the account fails without a connection, and nothing changes', async ({ page }) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await open(page, { sample: 'home' })
  await openProfile(page)
  await backupRow(page).click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  sb.offline = true
  await button(page, 'Delete account').click()
  const del = page.getByRole('dialog', { name: 'Delete your account?' })
  await del.getByLabel('Type delete to confirm').fill('delete')
  await del.getByRole('button', { name: 'Delete account' }).click()
  await expect(del).toContainText("Couldn't delete your account. Check your connection and try again.")
  expect(sb.users.has('me@example.com')).toBe(true)
  await expect(page.locator('.profile-where')).toHaveText('me@example.com')
})

test("another account's training is never mixed in: Cancel keeps this phone's, Replace takes the account's", async ({ page }) => {
  const sb = new FakeSupabase()
  sb.seed('other@example.com', {
    plates: [{ types: UPPER_LOWER, updated_at: '2026-12-20T00:00:00.000Z' }],
    days: [{ date: '2026-12-01', gym: 'lower', boulder: false, source: 'manual', updated_at: '2026-12-01T09:00:00.000Z' }],
  })
  await sb.attach(page)
  await open(page, { sample: 'home' })
  await openProfile(page)
  await backupRow(page).click()
  await signIn(page, 'me@example.com')
  await expect(sheet(page)).toContainText('Backed up just now')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await button(page, 'Sign out').click()
  await expect(backupRow(page)).toContainText('Off')

  await backupRow(page).click()
  await signIn(page, 'other@example.com')
  await expect(sheet(page)).toContainText("This phone's training belongs to another account.")
  await sheet(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(sheet(page).getByLabel('Email address')).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rok.auth'))).toBeNull()
  expect(sb.table('other@example.com', 'days')).toHaveLength(1)

  await signIn(page, 'other@example.com')
  await sheet(page).getByRole('button', { name: "Replace it with this account's training" }).click()
  await expect(sheet(page)).toContainText('Backed up just now')
  await expect(sheet(page)).toContainText('other@example.com')
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  const kept = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rok.days')!).days))
  expect(kept).toEqual(['2026-12-01'])
})

test("the front page's I already use Rok opens the Backup sheet over the split chooser", async ({ page }) => {
  const sb = new FakeSupabase()
  await sb.attach(page)
  await openFront(page)
  await button(page, 'I already use Rok').click()
  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page)).toBeFocused()
  await expect(chooser(page)).toBeAttached()
  await sheet(page).getByRole('button', { name: 'Done' }).click()
  await expect(chooser(page)).toBeVisible()
})

async function phone(browser: Browser, sb: FakeSupabase) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'Australia/Melbourne' })
  const page = await context.newPage()
  await sb.attach(page)
  return page
}

test('a set logged on one phone shows on another signed in to the same account', async ({ browser }) => {
  const sb = new FakeSupabase()
  const a = await phone(browser, sb)
  await open(a, { sample: 'fresh' })
  await button(a, 'Upper, lower').click()
  await a.locator('[data-pick="upper"]').click()
  await a.locator('.tray-cta').click()
  const picker = a.getByRole('dialog', { name: 'Add exercise' })
  await picker.getByRole('button', { name: 'Bench press', exact: true }).click()
  await a.locator('.dock-log').click()
  await button(a, 'Back to calendar').click()
  await openProfile(a)
  await backupRow(a).click()
  await signIn(a, 'me@example.com')
  await expect(sheet(a)).toContainText('Backed up just now')
  await expect.poll(() => sb.table('me@example.com', 'workouts').length).toBe(1)

  const b = await phone(browser, sb)
  await open(b, { sample: 'fresh' })
  await button(b, 'I already use Rok').click()
  await signIn(b, 'me@example.com')
  await expect(sheet(b)).toContainText('Backed up just now')
  await sheet(b).getByRole('button', { name: 'Done' }).click()
  await expect(day(b, '2026-12-29')).toHaveAttribute('aria-label', /Upper$/)
  await expect(b.locator('.tray-cta')).toHaveText('1 exercise, 1 set')
  await a.context().close()
  await b.context().close()
})

test("a set logged on a phone whose clock is behind still beats a removal from another phone", async ({ browser }) => {
  const sb = new FakeSupabase()
  // This phone's clock is 5 minutes behind the other's.
  const slow = await phone(browser, sb)
  await open(slow, { sample: 'fresh', at: '2026-12-29T09:55:00+11:00' })
  await button(slow, 'Upper, lower').click()
  await openProfile(slow)
  await backupRow(slow).click()
  await signIn(slow, 'me@example.com')
  await expect(sheet(slow)).toContainText('Backed up just now')
  await sheet(slow).getByRole('button', { name: 'Done' }).click()
  await button(slow, 'Back to calendar').click()

  const other = await phone(browser, sb)
  await open(other, { sample: 'fresh' })
  await button(other, 'I already use Rok').click()
  await signIn(other, 'me@example.com')
  await expect(sheet(other)).toContainText('Backed up just now')
  await sheet(other).getByRole('button', { name: 'Done' }).click()
  const logBench = async (page: Page) => {
    await page.locator('[data-pick="upper"]').click()
    await page.locator('.tray-cta').click()
    await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: 'Bench press', exact: true }).click()
    await page.locator('.dock-log').click()
    await button(page, 'Back to calendar').click()
  }
  const sync = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')))

  // The other phone logs a set on 29 Dec; this one receives it. Then the other clears the day.
  await logBench(other)
  await expect.poll(() => sb.table('me@example.com', 'workouts').length).toBe(1)
  await sync(slow)
  await expect(slow.locator('.tray-cta')).toHaveText('1 exercise, 1 set')
  await other.locator('[data-pick="upper"]').click()
  await other.getByRole('alertdialog', { name: 'Clear Upper from Tue 29 Dec?' }).getByRole('button', { name: 'Clear day' }).click()
  await expect.poll(() => (sb.table('me@example.com', 'workouts')[0].items as unknown[]).length).toBe(0)
  await sync(slow)
  await expect(day(slow, '2026-12-29')).toHaveAttribute('aria-label', /no gym/)

  // This phone logs a set on that day: it's later than the removal, whatever its clock says.
  await logBench(slow)
  await expect.poll(() => (sb.table('me@example.com', 'workouts')[0].items as unknown[]).length).toBe(1)
  await sync(slow)
  await expect(slow.locator('.tray-cta')).toHaveText('1 exercise, 1 set')
  await slow.context().close()
  await other.context().close()
})
