import { devices, expect, test, type Page } from '@playwright/test'
import { open, openFront } from './helpers'

// PRD-next Part 5: the front page for new visitors. Made-up data only.

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 Instagram 361.0.0.32.110 (iPhone15,2; iOS 18_2; en_AU; en; scale=3.00; 1179x2556; 677004521)'

const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const front = (page: Page) => page.locator('.front')
const chooser = (page: Page) => page.getByRole('dialog', { name: 'How do you split your training?' })
const steps = (page: Page) => page.getByRole('dialog', { name: 'Add to Home Screen' })
const count = (page: Page) => page.locator('.front-count')
const pick = (page: Page, name: string) => front(page).getByRole('button', { name, exact: true })

/** Every key in localStorage and every IndexedDB database. */
const storage = (page: Page) =>
  page.evaluate(async () => ({
    local: Object.fromEntries(
      Object.keys(localStorage)
        .sort()
        .map((k) => [k, localStorage.getItem(k)]),
    ),
    dbs: (await indexedDB.databases()).map((d) => d.name).sort(),
  }))

const LOGGED = JSON.stringify({
  version: 2,
  types: [
    { id: 'upper', name: 'Upper', colour: 'blue', areas: ['push', 'pull'], archived: false },
    { id: 'lower', name: 'Lower', colour: 'red', areas: ['legs', 'core'], archived: false },
  ],
  days: { '2026-12-22': { gym: 'upper', boulder: false, source: 'manual', updatedAt: 1 } },
  settings: { theme: 'system', splitChosen: true },
})

test('a new visitor sees the front page, and after choosing a split and reloading, the calendar', async ({ page }) => {
  await openFront(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Load the bar every time you train.')
  await expect(front(page)).toContainText('Rok is a training calendar for the gym and the climbing wall. Log your sets and reps, and see your lifts go up.')
  // On a computer the main button starts here, so there's no second way to do the same.
  await expect(button(page, 'Use it in this browser')).toHaveCount(0)
  await expect(button(page, 'I already use Rok')).toHaveCount(1)
  await button(page, 'Start using Rok').click()
  await expect(chooser(page)).toBeVisible()
  await expect(front(page)).toHaveCount(0)
  await button(page, 'Push, pull, legs').click()
  await page.reload()
  await page.locator('.days').waitFor()
  await expect(front(page)).toHaveCount(0)
  await expect(chooser(page)).toBeHidden()
})

test('with days logged, the front page never appears, not even for one frame', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => {
    if (/\/front\/|FrontPage/.test(r.url())) asked.push(r.url())
  })
  await page.addInitScript(() => {
    const w = window as unknown as { frontSeen: boolean }
    w.frontSeen = false
    new MutationObserver(() => {
      if (document.querySelector('.front')) w.frontSeen = true
    }).observe(document, { childList: true, subtree: true })
  })
  await open(page, { seed: { 'rok.days': LOGGED } })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { frontSeen: boolean }).frontSeen)).toBe(false)
  expect(await page.evaluate(() => document.documentElement.dataset.front)).toBeUndefined()
  // Its code isn't even fetched.
  expect(asked).toEqual([])
})

test('opened from the Home Screen with nothing yet, it goes to the split chooser', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00+11:00'))
  await page.goto('/')
  await expect(chooser(page)).toBeVisible()
  await expect(front(page)).toHaveCount(0)
})

test('the demo fills the week and the bar, saves nothing, and is read out', async ({ page }) => {
  await openFront(page)
  const before = await storage(page)
  expect(before).toEqual({ local: {}, dbs: [] })

  await expect(count(page)).toHaveText('2 gym days, 1 bouldering')
  await expect(count(page)).toHaveAttribute('aria-live', 'polite')
  await expect(front(page).locator('.barbell-plate')).toHaveCount(2)
  await expect(front(page).locator('[data-day="2026-12-28"]')).toHaveAttribute('aria-label', 'Monday 28 December, Upper')
  await expect(front(page).locator('[data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, no gym, bouldering')

  // A plate fills the next day and goes on the bar.
  await pick(page, 'Gym').click()
  await expect(count(page)).toHaveText('3 gym days, 1 bouldering')
  await expect(front(page).locator('[data-day="2026-12-31"]')).toHaveAttribute('aria-label', 'Thursday 31 December, Gym')
  await expect(front(page).locator('.barbell-plate')).toHaveCount(3)
  // The jug fills a day but adds nothing to the bar.
  await pick(page, 'Boulder').click()
  await expect(count(page)).toHaveText('3 gym days, 2 bouldering')
  await expect(front(page).locator('.barbell-plate')).toHaveCount(3)
  await pick(page, 'Upper').click()
  await pick(page, 'Lower').click()
  await expect(count(page)).toHaveText('5 gym days, 2 bouldering')
  await expect(front(page).locator('[data-day="2027-01-03"]')).toHaveAttribute('aria-label', 'Sunday 3 January, Lower')
  // The eighth tap starts a new week.
  await pick(page, 'Lower').click()
  await expect(count(page)).toHaveText('1 gym day, 0 bouldering')
  await expect(front(page).locator('[data-day="2026-12-28"]')).toHaveAttribute('aria-label', 'Monday 28 December, Lower')
  await expect(front(page).locator('[data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, no gym')
  await expect(front(page).locator('.barbell-plate')).toHaveCount(1)

  expect(await storage(page)).toEqual(before)
})

test('?welcome shows it over existing data, and Start using Rok goes back to the calendar changing nothing', async ({ page }) => {
  // Someone who already uses Rok: the calendar has opened and built its caches.
  await open(page, { seed: { 'rok.days': LOGGED, 'rok.hint': '1' } })
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rok.sets'))).not.toBeNull()
  await page.goto('/?welcome')
  await page.locator('.front-page').waitFor()
  const before = await storage(page)
  expect(Object.keys(before.local)).toEqual(['rok.days', 'rok.hint', 'rok.sets'])
  expect(before.dbs).toEqual(['rok'])
  // The address loses ?welcome, so a reload goes to the calendar.
  expect(new URL(page.url()).search).toBe('')
  await pick(page, 'Upper').click()
  await button(page, 'Start using Rok').click()
  await page.locator('.days').waitFor()
  await expect(front(page)).toHaveCount(0)
  await expect(chooser(page)).toHaveCount(0)
  await expect(page.locator('[data-day="2026-12-22"]')).toHaveAttribute('aria-label', 'Tuesday 22 December, Upper')
  expect(await storage(page)).toEqual(before)
})

test('left open while Rok is used in another tab, it starts from what that tab saved', async ({ context, page }) => {
  // This tab read an empty store when it opened. Starting from that copy would save it over the
  // other tab's days (PRD: never lose days already logged).
  await openFront(page)
  const other = await context.newPage()
  await openFront(other)
  await button(other, 'Start using Rok').click()
  await button(other, 'Push, pull, legs').click()
  await other.locator('[data-pick="push"]').click()
  await expect.poll(() => other.evaluate(() => localStorage.getItem('rok.days'))).toContain('2026-12-29')
  await other.close()

  await button(page, 'Start using Rok').click()
  await page.locator('.days').waitFor()
  await expect(page.locator('.days [data-day="2026-12-29"]')).toHaveAttribute('aria-label', 'Tuesday 29 December, Push')
  await expect(chooser(page)).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('rok.days'))).toContain('"2026-12-29":{"gym":"push"')
})

test('pressing Enter twice on Start using Rok leaves the split chooser open, with nothing chosen', async ({ page, browserName }) => {
  await openFront(page)
  await button(page, 'Start using Rok').focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(120)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(700)
  await expect(chooser(page)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('rok.days'))).toBeNull()
  // Focus waits in the chooser, as it does in a sheet: Tab goes on to its first split. (Safari's
  // Tab skips buttons unless "Press Tab to highlight each item" is on, so only in Chromium.)
  expect(await page.evaluate(() => document.activeElement?.matches('.chooser'))).toBe(true)
  if (browserName !== 'chromium') return
  await page.keyboard.press('Tab')
  await expect(button(page, 'Gym, upper, lower')).toBeFocused()
})

test('only a repeat of the tap that left is held back: after a tap elsewhere, the same spot works', async ({ page }) => {
  await openFront(page)
  await button(page, 'Start using Rok').click()
  await button(page, 'Push, pull, legs').click()
  await page.locator('[data-pick="pull"]').click()
  // The tray's button sits where Start using Rok was, a moment ago.
  await page.locator('.tray-cta').click()
  await expect(page.getByRole('dialog', { name: 'Add exercise' })).toBeVisible()
})

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE })

  test('a quick second tap on Use it in this browser goes nowhere, so the split chooser stays', async ({ page }) => {
    await openFront(page)
    const box = (await button(page, 'Use it in this browser').boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.click(x, y)
    await page.waitForTimeout(150)
    // Under the finger by now: one of the chooser's own buttons (I already use Rok, with online backup).
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent, [x, y])).toBe('I already use Rok')
    await page.mouse.click(x, y)
    await page.waitForTimeout(700)
    await expect(chooser(page)).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Backup' })).toBeHidden()
    expect(await page.evaluate(() => localStorage.getItem('rok.days'))).toBeNull()
    // A tap after that, or anywhere else, goes through as usual.
    await button(page, 'Push, pull, legs').click()
    await expect(chooser(page)).toBeHidden()
  })

  test('Add to Home Screen opens the steps; Use it in this browser goes to the split chooser', async ({ page }) => {
    await openFront(page)
    await expect(button(page, 'Start using Rok')).toHaveCount(0)
    await button(page, 'Add to Home Screen').click()
    await expect(steps(page)).toBeVisible()
    await expect(steps(page)).not.toContainText('Open this page in Safari first')
    await expect(steps(page).locator('li')).toHaveText([
      /Tap the menu, then Share\s*It’s beside the address\. If you can already see Share, tap that\./,
      /Choose Add to Home Screen\s*Scroll down the list to find it\./,
      /Turn on Open as Web App\s*Then tap Add\. Rok gets its own icon and opens without a connection\./,
    ])
    await expect(steps(page)).toContainText('Start from the new icon. Anything you log here in the browser may not carry over.')
    await expect(front(page).locator('.front-page')).toHaveAttribute('inert', '')
    await steps(page).getByRole('button', { name: 'Done' }).click()
    await expect(steps(page)).toBeHidden()
    await expect(front(page).locator('.front-page')).not.toHaveAttribute('inert', '')

    await button(page, 'Use it in this browser').click()
    await expect(chooser(page)).toBeVisible()
    await button(page, 'Push, pull, legs').click()
    // They chose the browser over the Home Screen here, so the one-time hint stays away.
    await page.waitForTimeout(400)
    await expect(page.getByRole('dialog', { name: 'Add Rok to your Home Screen' })).toBeHidden()
  })

})

test.describe('inside an app such as Instagram', () => {
  test.use({ userAgent: INSTAGRAM })

  test('the steps start with opening the page in Safari', async ({ page }) => {
    await openFront(page)
    await button(page, 'Add to Home Screen').click()
    await expect(steps(page).locator('.steps-safari')).toContainText('Open this page in Safari first')
  })
})

test('a phone browser that offers to install gets Install Rok, which shows its prompt', async ({ browserName, browser }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium has beforeinstallprompt')
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Australia/Melbourne' })
  const page = await context.newPage()
  await page.addInitScript(() => {
    // As Chrome does, before the app has started.
    document.addEventListener('DOMContentLoaded', () => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> }
      e.prompt = () => {
        ;(window as unknown as { prompted: boolean }).prompted = true
        return Promise.resolve()
      }
      e.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' })
      dispatchEvent(e)
    })
  })
  await openFront(page)
  await expect(button(page, 'Use it in this browser')).toBeVisible()
  await button(page, 'Install Rok').click()
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true)
  // The browser shows each offer once; after that the page starts here instead.
  await expect(button(page, 'Use it in this browser')).toHaveCount(0)
  await button(page, 'Start using Rok').click()
  await expect(chooser(page)).toBeVisible()
  await context.close()
})

test('an install offer that comes while the page is open moves nothing under the finger', async ({ browserName, browser }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium has beforeinstallprompt')
  // Chrome offers only after a tap and about 30 seconds, so often while someone tries the demo.
  const context = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Australia/Melbourne' })
  const page = await context.newPage()
  await openFront(page)
  const before = { go: await button(page, 'Start using Rok').boundingBox(), gym: await pick(page, 'Gym').boundingBox() }
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> }
    e.prompt = () => Promise.resolve()
    e.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' })
    dispatchEvent(e)
  })
  await expect(button(page, 'Use it in this browser')).toBeVisible()
  expect({ go: await button(page, 'Install Rok').boundingBox(), gym: await pick(page, 'Gym').boundingBox() }).toEqual(before)
  // Nor once the offer is used and the button starts here again.
  await button(page, 'Install Rok').click()
  expect({ go: await button(page, 'Start using Rok').boundingBox(), gym: await pick(page, 'Gym').boundingBox() }).toEqual(before)
  await context.close()
})

test('on a short phone the page scrolls and the tray sits at the end', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await openFront(page)
  const m = await page.evaluate(() => {
    const f = document.querySelector<HTMLElement>('.front')!
    f.scrollTop = f.scrollHeight
    const actions = document.querySelector<HTMLElement>('.front-actions')!.getBoundingClientRect()
    return { scrolls: f.scrollHeight > f.clientHeight, end: Math.round(actions.bottom), wide: document.documentElement.scrollWidth }
  })
  expect(m.scrolls).toBe(true)
  expect(m.end).toBe(667)
  expect(m.wide).toBe(375)
})

test('on a tall phone the tray sits at the bottom without scrolling', async ({ page }) => {
  await openFront(page)
  const m = await page.evaluate(() => {
    const f = document.querySelector<HTMLElement>('.front')!
    return { scrolls: f.scrollHeight > f.clientHeight, end: Math.round(document.querySelector('.front-actions')!.getBoundingClientRect().bottom) }
  })
  expect(m).toEqual({ scrolls: false, end: 844 })
})

test('up to 1,099 px it is the phone layout, centred; from 1,100 px the barbell runs the full width', async ({ page }) => {
  await page.setViewportSize({ width: 1099, height: 800 })
  await openFront(page)
  const narrow = await page.locator('.front-page').boundingBox()
  expect(narrow!.width).toBe(480)
  expect(narrow!.x).toBeCloseTo((1099 - 480) / 2, 0)

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('.front-page')).toHaveAttribute('data-layout', 'computer')
  const bar = await front(page).locator('.barbell-bar').boundingBox()
  expect(bar!.x).toBe(0)
  expect(bar!.width).toBe(1280 - 64)
  await expect(front(page)).toContainText('It’s made for your phone, so open this page there if you can.')
})

test('crossing 1,100 px, such as turning an iPad, keeps focus on the same button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openFront(page)
  await expect(page.locator('.front-page')).toHaveAttribute('data-layout', 'computer')
  await pick(page, 'Gym').focus()
  await page.setViewportSize({ width: 1000, height: 800 })
  await expect(page.locator('.front-page')).toHaveAttribute('data-layout', 'phone')
  await expect(pick(page, 'Gym')).toBeFocused()
  await button(page, 'Start using Rok').focus()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('.front-page')).toHaveAttribute('data-layout', 'computer')
  await expect(button(page, 'Start using Rok')).toBeFocused()
})

test('with Reduce Motion on, plates appear in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openFront(page)
  await pick(page, 'Gym').click()
  await pick(page, 'Boulder').click()
  await expect(front(page).locator('.barbell-plate')).toHaveCount(3)
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
})
