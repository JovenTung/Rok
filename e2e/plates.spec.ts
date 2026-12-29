import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const day = (page: Page, key: string) => page.locator(`[data-day="${key}"]`)
const pick = (page: Page, id: string) => page.locator(`[data-pick="${id}"]`)
const trayIds = (page: Page) =>
  page.locator('.tray-pick[data-pick]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pick')))
const chooser = (page: Page) => page.getByRole('dialog', { name: 'How do you split your training?' })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Your plates' })
const name = (page: Page, i: number) => page.locator('.sheet-name').nth(i)
const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

const decemberLabels = (page: Page) =>
  page.locator('[data-day^="2026-12"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))

async function openSheet(page: Page) {
  await button(page, 'Edit plates').click()
  await expect(sheet(page)).toBeVisible()
}

test.describe('first open', () => {
  test('choose a split, log a day, rename its plate, and it all survives a reload', async ({ page }) => {
    await open(page, { sample: 'fresh' })
    await expect(chooser(page)).toBeVisible()
    await button(page, 'Push, pull, legs').click()
    await expect(chooser(page)).toBeHidden()
    await expect.poll(() => trayIds(page)).toEqual(['push', 'pull', 'legs', 'jug'])

    await pick(page, 'pull').click()
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Pull')

    await openSheet(page)
    await page.locator('[data-name="pull"]').fill('Back')
    await button(page, 'Done').click()
    await expect(sheet(page)).toBeHidden()
    await expect(button(page, 'Edit plates')).toBeFocused()
    await expect(pick(page, 'pull').locator('.tray-name')).toHaveText('Back')
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Back')

    await page.reload()
    await page.locator('.days').waitFor()
    await expect(chooser(page)).toHaveCount(0)
    await expect(pick(page, 'pull').locator('.tray-name')).toHaveText('Back')
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', 'Tuesday 29 December, Back')
  })

  test('"Set up my own" opens the sheet with the default plates', async ({ page }) => {
    await open(page, { sample: 'fresh' })
    await button(page, 'Set up my own').click()
    await expect(chooser(page)).toBeHidden()
    await expect(sheet(page)).toBeVisible()
    await expect(page.locator('.sheet-name')).toHaveCount(3)
    await page.reload()
    await page.locator('.days').waitFor()
    await expect(chooser(page)).toHaveCount(0)
  })

  test('someone with logged days never sees the chooser', async ({ page }) => {
    await open(page, { sample: 'home' })
    await expect(chooser(page)).toHaveCount(0)
  })
})

test.describe('editing plates', () => {
  test.beforeEach(({ page }) => open(page, { sample: 'home' }))

  test('the sheet closes with Escape and the tap behind it, and the screen behind is inert', async ({ page }) => {
    await openSheet(page)
    expect(await page.locator('.home').evaluate((e) => (e as HTMLElement).inert)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toBeHidden()
    await expect(button(page, 'Edit plates')).toBeFocused()
    expect(await page.locator('.home').evaluate((e) => (e as HTMLElement).inert)).toBe(false)

    await openSheet(page)
    await page.mouse.click(195, 60)
    await expect(sheet(page)).toBeHidden()
  })

  test('removing a plate keeps its days, and Undo brings it back', async ({ page }) => {
    await openSheet(page)
    await button(page, 'Remove Upper').click()
    await expect(page.locator('.undo')).toContainText('Upper removed')
    await expect.poll(() => trayIds(page)).toEqual(['gym', 'lower', 'jug'])
    await expect(day(page, '2026-12-01')).toHaveAttribute('aria-label', 'Tuesday 1 December, Upper')
    await expect(day(page, '2026-12-01').locator('[data-colour]')).toHaveAttribute('data-colour', 'blue')

    await button(page, 'Undo').click()
    await expect.poll(() => trayIds(page)).toEqual(['gym', 'upper', 'lower', 'jug'])
    await expect(page.locator('.undo')).toHaveAttribute('data-on', 'false')

    await button(page, 'Remove Upper').click()
    await button(page, 'Done').click()
    await day(page, '2026-12-08').click()
    await expect(page.locator('.tray h2')).toHaveText('Upper, Tue 8 December')
    await expect(pick(page, 'upper')).toHaveCount(0)

    // Undo ends when the sheet closes.
    await openSheet(page)
    await expect(page.locator('.undo')).toHaveAttribute('data-on', 'false')
  })

  test('changing split and back leaves every day as it was', async ({ page }) => {
    const before = await decemberLabels(page)
    await openSheet(page)
    await expect(button(page, 'Gym, upper, lower')).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Push, pull, legs').click()
    await expect(page.locator('.undo')).toContainText('Split changed')
    await expect.poll(() => trayIds(page)).toEqual(['push', 'pull', 'legs', 'jug'])
    await expect.poll(() => decemberLabels(page)).toEqual(before)
    await button(page, 'Gym, upper, lower').click()
    await expect.poll(() => trayIds(page)).toEqual(['gym', 'upper', 'lower', 'jug'])
    await expect(button(page, 'Gym, upper, lower')).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Done').click()
    await expect.poll(() => decemberLabels(page)).toEqual(before)
  })

  test('recolouring swaps colours, so no two plates share one', async ({ page }) => {
    const colours = () =>
      page.locator('.tray-pick[data-pick]:not([data-pick="jug"]) [data-colour]').evaluateAll((els) =>
        els.map((e) => e.getAttribute('data-colour')),
      )
    expect(await colours()).toEqual(['yellow', 'blue', 'red'])
    await openSheet(page)
    await button(page, 'Change colour of Gym').click()
    await expect(button(page, 'Blue')).toBeVisible()
    await button(page, 'Blue').click()
    expect(await colours()).toEqual(['blue', 'yellow', 'red'])
    await button(page, 'Pink').click()
    expect(await colours()).toEqual(['pink', 'yellow', 'red'])
    await expect(day(page, '2026-12-07').locator('[data-colour]')).toHaveAttribute('data-colour', 'pink')
  })

  test('adding plates: focus and names, five at most, duplicate and empty names go back', async ({ page }) => {
    await openSheet(page)
    await button(page, 'Add a plate').click()
    await expect(name(page, 3)).toBeFocused()
    await expect(name(page, 3)).toHaveValue('New plate')
    expect(await name(page, 3).evaluate((e: HTMLInputElement) => [e.selectionStart, e.selectionEnd])).toEqual([0, 9])

    await button(page, 'Add a plate').click()
    await expect(name(page, 4)).toHaveValue('New plate 2')
    await expect(button(page, 'Add a plate')).toHaveCount(0)
    await expect.poll(() => trayIds(page)).toHaveLength(6)

    await name(page, 4).fill('gym ')
    await name(page, 4).press('Enter')
    await expect(name(page, 4)).toHaveValue('New plate 2')
    await name(page, 4).fill('')
    await name(page, 4).press('Enter')
    await expect(name(page, 4)).toHaveValue('New plate 2')
    await name(page, 4).fill('Arms and abs!')
    await expect(name(page, 4)).toHaveValue('Arms and abs')
  })

  test('a new plate named like a removed one brings it back with its days', async ({ page }) => {
    await openSheet(page)
    await button(page, 'Remove Upper').click()
    await button(page, 'Add a plate').click()
    await name(page, 2).fill('Upper')
    await name(page, 2).press('Enter')
    await expect.poll(() => trayIds(page)).toEqual(['gym', 'lower', 'upper', 'jug'])
    // It keeps the new row's colour, the first free one.
    await expect(day(page, '2026-12-01')).toHaveAttribute('aria-label', 'Tuesday 1 December, Upper')
    await expect(day(page, '2026-12-01').locator('[data-colour]')).toHaveAttribute('data-colour', 'blue')
  })

  test('the last plate cannot be removed', async ({ page }) => {
    await openSheet(page)
    await button(page, 'Full body').click()
    await expect(page.locator('.sheet-name')).toHaveCount(1)
    await expect(button(page, 'Remove Full body')).toBeDisabled()
  })
})

test('five plates fit one row at 375×667, with the small jug', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await open(page, { sample: 'five' })
  const m = await page.evaluate(() => {
    const picks = [...document.querySelectorAll<HTMLElement>('.tray-pick')].map((e) => e.getBoundingClientRect())
    const full = document.querySelector<HTMLElement>('[data-pick="full"] .tray-name')!
    return {
      tops: new Set(picks.map((r) => Math.round(r.top))).size,
      minWidth: Math.min(...picks.map((r) => r.width)),
      right: Math.max(...picks.map((r) => r.right)),
      fullFits: full.scrollWidth <= full.clientWidth || getComputedStyle(full).textOverflow === 'ellipsis',
      jug: document.querySelector('[data-pick="jug"] .tray-jug svg')!.getAttribute('width'),
      scroll: document.documentElement.scrollWidth,
    }
  })
  expect(m.tops).toBe(1)
  expect(m.minWidth).toBeGreaterThanOrEqual(44)
  expect(m.right).toBeLessThanOrEqual(375)
  expect(m.scroll).toBeLessThanOrEqual(375)
  expect(m.fullFits).toBe(true)
  expect(m.jug).toBe('46')
})

test('a day whose plate is missing shows a grey "Gym" plate', async ({ page }) => {
  const store = {
    version: 2,
    types: [{ id: 'push', name: 'Push', colour: 'blue', areas: ['push', 'core'], archived: false }],
    days: { '2026-12-01': { gym: 'gone', boulder: false, source: 'manual', updatedAt: 0 } },
    settings: { theme: 'system', splitChosen: true },
  }
  await open(page, { seed: { 'rok.days': JSON.stringify(store) } })
  await expect(day(page, '2026-12-01')).toHaveAttribute('aria-label', 'Tuesday 1 December, Gym')
  await expect(day(page, '2026-12-01').locator('[data-colour]')).toHaveAttribute('data-colour', 'grey')
  await expect(page.locator('.barbell-plate')).toHaveCount(1)
})

test('purple has a light inner edge in dark mode only', async ({ page }) => {
  const edge = () =>
    day(page, '2026-12-15')
      .locator('[data-colour="purple"]')
      .evaluate((e) => getComputedStyle(e).boxShadow)
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, { sample: 'five' })
  expect(await edge()).toContain('rgb(169, 139, 224)')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(edge).not.toContain('rgb(169, 139, 224)')
})
