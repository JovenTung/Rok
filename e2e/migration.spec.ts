import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// Version 1 data, as saved by steps 1–4 before plates could be edited.
const v1Days = {
  '2025-11-03': { gym: 'gym', boulder: false, source: 'manual', updatedAt: 1 },
  '2026-12-01': { gym: 'upper', boulder: false, source: 'manual', updatedAt: 2 },
  '2026-12-02': { gym: 'lower', boulder: false, source: 'manual', updatedAt: 3 },
  '2026-12-03': { gym: null, boulder: true, source: 'manual', updatedAt: 4 },
  '2026-12-07': { gym: 'gym', boulder: false, source: 'manual', updatedAt: 5 },
  '2026-12-08': { gym: 'upper', boulder: true, source: 'manual', updatedAt: 6 },
}
const v1 = JSON.stringify({ version: 1, days: v1Days, settings: { theme: 'light' } })

const labels: Record<string, string> = {
  '2026-12-01': 'Tuesday 1 December, Upper',
  '2026-12-02': 'Wednesday 2 December, Lower',
  '2026-12-03': 'Thursday 3 December, no gym, bouldering',
  '2026-12-07': 'Monday 7 December, Gym',
  '2026-12-08': 'Tuesday 8 December, Upper, bouldering',
}

async function expectLabels(page: Page) {
  for (const [k, label] of Object.entries(labels)) {
    await expect(page.locator(`[data-day="${k}"]`)).toHaveAttribute('aria-label', label)
  }
}

const stored = (page: Page) =>
  page.evaluate(() => ({ days: localStorage.getItem('rok.days'), v1: localStorage.getItem('rok.days.v1') }))

test('version 1 days come through unchanged, with an untouched copy kept', async ({ page }) => {
  await open(page, { seed: { 'rok.days': v1 } })

  await expectLabels(page)
  await expect(page.getByRole('dialog', { name: 'How do you split your training?' })).toHaveCount(0)
  await expect(page.locator('[data-pick]')).toHaveCount(4)
  for (const [id, name] of [['gym', 'Gym'], ['upper', 'Upper'], ['lower', 'Lower']]) {
    await expect(page.locator(`[data-pick="${id}"] .tray-name`)).toHaveText(name)
  }

  const after = await stored(page)
  expect(after.v1).toBe(v1)
  const store = JSON.parse(after.days!)
  expect(store.version).toBe(2)
  expect(store.days).toEqual(v1Days)
  expect(store.settings).toEqual({ theme: 'light', splitChosen: true })

  // A second load changes nothing.
  await page.reload()
  await page.locator('.days').waitFor()
  await expectLabels(page)
  expect(await stored(page)).toEqual(after)
})
