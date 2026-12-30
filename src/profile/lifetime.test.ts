import { describe, expect, it } from 'vitest'
import { dateKey } from '../calendar/monthMath'
import { defaultTypes } from '../storage/plates'
import type { DateKey, DayLog, DayStore, SessionType } from '../storage/types'
import { eachLine, lifetime, totalsLine } from './lifetime'

const log = (gym: string | null, boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: 1 })

/** `n` days in a row from `from`, each on the plate `plates[i % plates.length]`. */
function run(n: number, plates: (string | null)[], from = '2026-01-01', boulder = false): Record<DateKey, DayLog> {
  const [y, m, d] = from.split('-').map(Number)
  const out: Record<DateKey, DayLog> = {}
  for (let i = 0; i < n; i++) out[dateKey(new Date(y, m - 1, d + i))] = log(plates[i % plates.length], boulder)
  return out
}

const store = (days: Record<DateKey, DayLog>, types: SessionType[] = defaultTypes()): DayStore => ({
  version: 2,
  types,
  days,
  settings: { theme: 'system', splitChosen: true },
})

describe('the lifetime barbell', () => {
  it('has one plate a day while that keeps it to 20 plates, and says nothing about it', () => {
    const five = lifetime(store(run(5, ['upper'])))
    expect(five.each).toBe(1)
    expect(five.plates).toHaveLength(5)
    expect(eachLine(five.each)).toBe('')

    const twenty = lifetime(store(run(20, ['upper'])))
    expect(twenty.each).toBe(1)
    expect(twenty.plates).toHaveLength(20)
  })

  it('moves to 10, 25, 50 or 100 days a plate, the smallest that keeps it to 20', () => {
    const at = (n: number) => lifetime(store(run(n, ['upper'])))
    expect([at(21).each, at(21).plates.length]).toEqual([10, 2])
    expect([at(200).each, at(200).plates.length]).toEqual([10, 20])
    expect([at(201).each, at(201).plates.length]).toEqual([10, 20])
    expect([at(211).each, at(211).plates.length]).toEqual([25, 8])
    expect([at(600).each, at(600).plates.length]).toEqual([50, 12])
    expect([at(1200).each, at(1200).plates.length]).toEqual([100, 12])
    expect(eachLine(10)).toBe('Each plate is 10 days of one type')
  })

  it('counts each plate on its own, so 21 days spread over three plates is 21 plates at one a day, and none at ten', () => {
    const spread = lifetime(store(run(21, ['gym', 'upper', 'lower'])))
    expect(spread.each).toBe(10)
    expect(spread.plates).toEqual([])
  })

  it('adds plates in the order each one was reached, in its plate colour', () => {
    // Upper reaches 10 on day 10, lower reaches 10 on day 20, upper reaches 20 on day 25.
    const days = { ...run(10, ['upper'], '2026-01-01'), ...run(10, ['lower'], '2026-01-11'), ...run(11, ['upper'], '2026-01-21') }
    const l = lifetime(store(days))
    expect(l.each).toBe(10)
    expect(l.plates.map((p) => p.colour)).toEqual(['blue', 'red', 'blue'])
    expect(new Set(l.plates.map((p) => p.key)).size).toBe(3)
  })

  it("uses a custom plate's own colour, keeps an archived plate's, and greys a missing one", () => {
    const types: SessionType[] = [
      ...defaultTypes(),
      { id: 'p1', name: 'Arms', colour: 'purple', areas: [], archived: false },
      { id: 'old', name: 'Push', colour: 'pink', areas: [], archived: true },
    ]
    const days = { ...run(2, ['p1'], '2026-03-01'), ...run(1, ['old'], '2026-03-05'), ...run(1, ['gone'], '2026-03-07') }
    expect(lifetime(store(days, types)).plates.map((p) => p.colour)).toEqual(['purple', 'purple', 'pink', 'grey'])
  })

  it('leaves bouldering off the bar but counts it', () => {
    const days = { ...run(3, ['upper'], '2026-02-01'), ...run(2, [null], '2026-02-10', true), ...run(1, ['lower'], '2026-02-20', true) }
    const l = lifetime(store(days))
    expect(l.plates).toHaveLength(4)
    expect([l.gym, l.boulder]).toEqual([4, 3])
  })

  it('colours the profile plate by the plate with the most days, or the first plate with none', () => {
    const days = { ...run(3, ['lower'], '2026-02-01'), ...run(5, ['upper'], '2026-02-10'), ...run(4, ['gym'], '2026-03-01') }
    expect(lifetime(store(days)).favourite).toBe('blue')
    expect(lifetime(store({})).favourite).toBe('yellow')
  })
})

describe('the totals line', () => {
  it('says how many days since the month of the first one, with the year only when it is not this year', () => {
    const days = { ...run(126, ['upper'], '2026-01-05'), ...run(57, [null], '2026-06-01', true) }
    expect(totalsLine(lifetime(store(days)), '2026-12-31')).toBe('126 gym days, 57 bouldering since January')
    expect(totalsLine(lifetime(store(run(2, [null], '2025-03-30', true))), '2026-12-31')).toBe('0 gym days, 2 bouldering since March 2025')
    expect(totalsLine(lifetime(store(run(1, ['gym'], '2026-12-31'))), '2026-12-31')).toBe('1 gym day, 0 bouldering since December')
  })

  it('has no "since" with nothing logged', () => {
    expect(totalsLine(lifetime(store({})), '2026-12-31')).toBe('0 gym days, 0 bouldering')
  })
})
