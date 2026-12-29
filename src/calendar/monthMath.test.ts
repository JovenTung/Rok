import { describe, expect, it } from 'vitest'
import {
  addMonths,
  dateKey,
  dayKeysOf,
  isFuture,
  keyToDate,
  longDayName,
  shortDayName,
  monthLayout,
  monthOf,
  sameMonth,
  todayKey,
} from './monthMath'

describe('test setup', () => {
  it('runs in Melbourne time', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Australia/Melbourne')
  })
})

describe('monthLayout', () => {
  it.each([
    [2026, 5, 0], // June 2026 starts Monday
    [2026, 8, 1], // September, Tuesday
    [2026, 3, 2], // April, Wednesday
    [2026, 0, 3], // January, Thursday
    [2026, 4, 4], // May, Friday
    [2026, 7, 5], // August, Saturday
    [2026, 1, 6], // February, Sunday
  ])('%i-%i starts in column %i', (y, m, lead) => {
    expect(monthLayout({ y, m }).lead).toBe(lead)
  })

  it('handles leap February', () => {
    expect(monthLayout({ y: 2028, m: 1 }).length).toBe(29)
    expect(monthLayout({ y: 2026, m: 1 }).length).toBe(28)
  })

  it('counts 4, 5 and 6 row months', () => {
    expect(monthLayout({ y: 2027, m: 1 }).rows).toBe(4)
    expect(monthLayout({ y: 2026, m: 11 }).rows).toBe(5)
    expect(monthLayout({ y: 2026, m: 10 }).rows).toBe(6)
    expect(monthLayout({ y: 2026, m: 2 }).rows).toBe(6)
    expect(monthLayout({ y: 2026, m: 7 }).rows).toBe(6)
  })
})

describe('addMonths', () => {
  it('crosses December to January and back', () => {
    expect(addMonths({ y: 2026, m: 11 }, 1)).toEqual({ y: 2027, m: 0 })
    expect(addMonths({ y: 2027, m: 0 }, -1)).toEqual({ y: 2026, m: 11 })
    expect(addMonths({ y: 2026, m: 5 }, -18)).toEqual({ y: 2024, m: 11 })
  })
  it('compares months', () => {
    expect(sameMonth({ y: 2026, m: 11 }, monthOf('2026-12-29'))).toBe(true)
    expect(sameMonth({ y: 2026, m: 11 }, { y: 2027, m: 11 })).toBe(false)
  })
})

describe('dateKey', () => {
  it('uses the local day at 8:00 am, where toISOString gives yesterday', () => {
    const d = new Date('2026-12-28T21:00:00Z')
    expect(d.toISOString().slice(0, 10)).toBe('2026-12-28')
    expect(dateKey(d)).toBe('2026-12-29')
  })
  it('uses the local day at 11:30 pm', () => {
    expect(dateKey(new Date('2026-12-29T12:30:00Z'))).toBe('2026-12-29')
  })
  it('handles daylight saving ending (5 April 2026)', () => {
    expect(dateKey(new Date('2026-04-04T15:30:00Z'))).toBe('2026-04-05')
    expect(dateKey(new Date('2026-04-04T16:30:00Z'))).toBe('2026-04-05')
  })
  it('handles daylight saving starting (4 October 2026)', () => {
    expect(dateKey(new Date('2026-10-03T15:30:00Z'))).toBe('2026-10-04')
    expect(dateKey(new Date('2026-10-03T16:30:00Z'))).toBe('2026-10-04')
  })
  it('lists every day of DST months exactly once', () => {
    const april = dayKeysOf({ y: 2026, m: 3 })
    expect(april).toHaveLength(30)
    expect(new Set(april).size).toBe(30)
    expect(april[0]).toBe('2026-04-01')
    expect(april[29]).toBe('2026-04-30')
    const october = dayKeysOf({ y: 2026, m: 9 })
    expect(october).toHaveLength(31)
    expect(new Set(october).size).toBe(31)
    expect(october[30]).toBe('2026-10-31')
  })
  it('round-trips through keyToDate', () => {
    for (const k of ['2026-04-05', '2026-10-04', '2028-02-29', '2026-12-31']) {
      expect(dateKey(keyToDate(k))).toBe(k)
    }
  })
  it('reads today from the clock', () => {
    expect(todayKey(new Date(2026, 11, 29, 0, 5))).toBe('2026-12-29')
  })
})

describe('labels and rules', () => {
  it('names a day in full', () => {
    expect(longDayName('2026-12-29')).toBe('Tuesday 29 December')
    expect(longDayName('2026-11-01')).toBe('Sunday 1 November')
    expect(shortDayName('2026-12-29')).toBe('Tue 29 Dec')
    expect(shortDayName('2027-01-03')).toBe('Sun 3 Jan')
  })
  it('knows future days', () => {
    expect(isFuture('2026-12-30', '2026-12-29')).toBe(true)
    expect(isFuture('2026-12-29', '2026-12-29')).toBe(false)
    expect(isFuture('2026-11-30', '2026-12-29')).toBe(false)
  })
})
