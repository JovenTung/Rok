import { describe, expect, it } from 'vitest'
import { defaultTypes, SPLITS } from '../storage/plates'
import type { DayLog, DayStore, SessionType, TopSet } from '../storage/types'
import {
  barUnit,
  changeNote,
  changeShort,
  daysTitle,
  kgAxis,
  kgText,
  kindsInOrder,
  latestLift,
  liftColour,
  liftPoints,
  liftsInRange,
  monthTotals,
  rangeStart,
} from './series'

const TODAY = '2026-12-29' // a Tuesday
const top = (exerciseId: string, date: string, kg: number, reps = 8): TopSet => ({ exerciseId, date, kg, reps })
const day = (gym: string | null, boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: 1 })
const store = (types: SessionType[], days: Record<string, DayLog> = {}): DayStore => ({
  version: 2,
  types,
  days,
  settings: { theme: 'system', splitChosen: true },
})
const pts = (list: { date: string; kg: number }[]) => list.map((p) => `${p.date} ${p.kg}`)

describe('rangeStart', () => {
  it('starts on the 1st of the month, N - 1 months back', () => {
    expect(rangeStart(TODAY, 3)).toBe('2026-10-01')
    expect(rangeStart(TODAY, 6)).toBe('2026-07-01')
    expect(rangeStart(TODAY, 12)).toBe('2026-01-01')
    expect(rangeStart('2026-03-15', 6)).toBe('2025-10-01')
  })
})

describe('liftPoints', () => {
  it('3M: one point per Monday-to-Sunday week, the heaviest set in it', () => {
    const tops = [top('b', '2026-12-14', 57.5), top('b', '2026-12-21', 60), top('b', '2026-12-23', 62.5)]
    expect(pts(liftPoints(tops, TODAY, 3))).toEqual(['2026-12-14 57.5', '2026-12-23 62.5'])
  })

  it('6M: one point per fortnight, counted back from this week', () => {
    const tops = [top('b', '2026-12-07', 55), top('b', '2026-12-14', 57.5), top('b', '2026-12-21', 60), top('b', '2026-12-28', 62.5)]
    expect(pts(liftPoints(tops, TODAY, 6))).toEqual(['2026-12-14 57.5', '2026-12-28 62.5'])
  })

  it('1Y: one point per calendar month', () => {
    const tops = [top('b', '2026-03-03', 40), top('b', '2026-03-20', 45), top('b', '2026-06-01', 50)]
    expect(pts(liftPoints(tops, TODAY, 12))).toEqual(['2026-03-20 45', '2026-06-01 50'])
  })

  it('skips empty periods instead of drawing them as zero', () => {
    const tops = [top('b', '2026-10-05', 50), top('b', '2026-12-21', 60)]
    expect(pts(liftPoints(tops, TODAY, 3))).toEqual(['2026-10-05 50', '2026-12-21 60'])
  })

  it('a tie on weight goes to the set with more reps', () => {
    const tops = [top('b', '2026-12-21', 60, 6), top('b', '2026-12-22', 60, 9)]
    expect(liftPoints([...tops, top('b', '2026-12-07', 50)], TODAY, 3).at(-1)).toEqual({ date: '2026-12-22', kg: 60, reps: 9 })
  })

  it('leaves out sets before the range and after today', () => {
    const tops = [top('b', '2026-06-30', 99), top('b', '2026-07-01', 50), top('b', '2026-09-01', 55), top('b', '2026-12-30', 99)]
    expect(pts(liftPoints(tops, TODAY, 6))).toEqual(['2026-07-01 50', '2026-09-01 55'])
  })

  it('two sessions in one period still make a chart: one point each', () => {
    const tops = [top('b', '2026-12-21', 60), top('b', '2026-12-28', 62.5)]
    expect(pts(liftPoints(tops, TODAY, 6))).toEqual(['2026-12-21 60', '2026-12-28 62.5'])
  })

  it('a single session is a single point', () => {
    expect(pts(liftPoints([top('b', '2026-12-21', 60)], TODAY, 6))).toEqual(['2026-12-21 60'])
  })
})

describe('liftsInRange', () => {
  const tops = [
    top('bench', '2026-08-03', 52.5),
    top('bench', '2026-12-28', 62.5),
    top('squat', '2026-08-04', 70),
    top('squat', '2026-12-22', 85),
    top('row', '2026-09-01', 60),
    top('row', '2026-12-01', 55), // got lighter
    top('curl', '2026-12-28', 12.5), // one session: left out
    top('old', '2025-01-01', 40),
    top('old', '2025-02-01', 45), // nothing in range: left out
  ]

  it('keeps lifts with at least two sessions in the range, most improved first', () => {
    const lifts = liftsInRange(tops, TODAY, 6)
    expect(lifts.map((l) => [l.id, l.change])).toEqual([
      ['squat', 15],
      ['bench', 10],
      ['row', -5],
    ])
  })

  it('opens on the lift trained most recently', () => {
    expect(latestLift(liftsInRange(tops, TODAY, 6))?.id).toBe('bench')
    expect(latestLift([])).toBeNull()
  })

  it('equal changes go to the more recent lift first', () => {
    const same = [top('a', '2026-09-01', 50), top('a', '2026-10-01', 55), top('z', '2026-09-01', 50), top('z', '2026-12-01', 55)]
    expect(liftsInRange(same, TODAY, 6).map((l) => l.id)).toEqual(['z', 'a'])
  })
})

describe('words', () => {
  it('describes the change over the range in plain words', () => {
    expect(changeNote(10, 6)).toBe('up 10 kg in 6 months')
    expect(changeNote(-2.5, 3)).toBe('down 2.5 kg in 3 months')
    expect(changeNote(0, 3)).toBe('same as 3 months ago')
    expect(changeNote(5, 12)).toBe('up 5 kg in a year')
    expect(changeNote(0, 12)).toBe('same as a year ago')
  })

  it('writes the short change for the list', () => {
    expect(changeShort(15)).toBe('+15 kg')
    expect(changeShort(7.5)).toBe('+7.5 kg')
    expect(changeShort(-2.5)).toBe('−2.5 kg')
    expect(changeShort(0)).toBe('Same')
  })

  it('shows 0 kg as Body', () => {
    expect(kgText(62.5)).toBe('62.5 kg')
    expect(kgText(60)).toBe('60 kg')
    expect(kgText(0)).toBe('Body')
  })

  it('titles the Days tab by range, or by the month tapped', () => {
    expect(daysTitle(6, null, 2026)).toBe('Last 6 months')
    expect(daysTitle(12, null, 2026)).toBe('Last 12 months')
    expect(daysTitle(6, { y: 2026, m: 11 }, 2026)).toBe('December')
    expect(daysTitle(12, { y: 2025, m: 11 }, 2026)).toBe('December 2025')
  })
})

describe('kgAxis', () => {
  it('picks three or four round grid lines around the line', () => {
    expect(kgAxis(52.5, 62.5)).toEqual({ from: 50, to: 65, ticks: [50, 55, 60, 65] })
    expect(kgAxis(100, 180)).toEqual({ from: 100, to: 200, ticks: [100, 150, 200] })
  })

  it('never has a zero-height axis', () => {
    expect(kgAxis(60, 60)).toEqual({ from: 60, to: 61, ticks: [60, 61] })
    expect(kgAxis(0, 0)).toEqual({ from: 0, to: 1, ticks: [0, 1] })
  })
})

describe('liftColour (F8)', () => {
  const gul = store(defaultTypes())
  const ppl = store(SPLITS[1].plates)

  it('takes the first active plate with areas that covers the lift', () => {
    expect(liftColour('push', gul, [])).toBe('blue') // Upper; Gym has no areas
    expect(liftColour('legs', gul, [])).toBe('red') // Lower
    expect(liftColour('core', ppl, [])).toBe('blue') // Push is first and covers core
  })

  it('otherwise the active plate it was logged under most, then the first plate', () => {
    const mine: SessionType[] = [
      { id: 'a', name: 'A', colour: 'pink', areas: [], archived: false },
      { id: 'b', name: 'B', colour: 'purple', areas: [], archived: false },
      { id: 'old', name: 'Old', colour: 'red', areas: [], archived: true },
    ]
    const s = store(mine, { '2026-12-01': day('b'), '2026-12-02': day('b'), '2026-12-03': day('a'), '2026-12-04': day('old'), '2026-12-05': day('old'), '2026-12-06': day('old') })
    expect(liftColour(null, s, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])).toBe('purple')
    expect(liftColour('push', s, [])).toBe('pink')
  })
})

describe('Days', () => {
  const types: SessionType[] = [
    { id: 'push', name: 'Push', colour: 'blue', areas: ['push'], archived: false },
    { id: 'pull', name: 'Pull', colour: 'red', areas: ['pull'], archived: false },
    { id: 'upper', name: 'Upper', colour: 'blue', areas: [], archived: true },
    { id: 'lower', name: 'Lower', colour: 'red', areas: [], archived: true },
  ]
  const days = {
    '2026-12-01': day('push', true),
    '2026-12-02': day('pull'),
    '2026-12-03': day(null, true),
    '2026-11-10': day('upper'),
    '2026-06-30': day('push'), // before 6M
    '2026-12-30': day('push'), // after today
    '2026-10-05': day('gone'), // a plate that isn't in types
  }

  it('totals each month in the range, empty months included', () => {
    const t = monthTotals(days, TODAY, 6)
    expect(t.map((x) => `${x.y}-${x.m + 1} ${x.gym}/${x.boulder}`)).toEqual(['2026-7 0/0', '2026-8 0/0', '2026-9 0/0', '2026-10 1/0', '2026-11 1/0', '2026-12 2/2'])
    expect(t[5].byPlate).toEqual({ push: 1, pull: 1 })
  })

  it('lists active plates in tray order, then removed ones that have days in range', () => {
    const kinds = kindsInOrder(types, monthTotals(days, TODAY, 6))
    expect(kinds.map((k) => `${k.name} ${k.colour}`)).toEqual(['Push blue', 'Pull red', 'Upper grey', 'Gym grey'])
    expect(kindsInOrder(types, monthTotals(days, TODAY, 3)).map((k) => k.id)).toEqual(['push', 'pull', 'upper', 'gone'])
    expect(kindsInOrder(types, monthTotals(days, '2026-12-29', 6).slice(5)).map((k) => k.id)).toEqual(['push', 'pull'])
  })

  it('shrinks the bars only when a month would not fit', () => {
    const month = (gym: number, boulder: number) => ({ y: 2026, m: 0, gym, boulder, byPlate: {} })
    expect(barUnit([month(15, 7)], 132, 68)).toBe(8)
    expect(barUnit([month(24, 2)], 132, 68)).toBe(5.5)
    expect(barUnit([month(4, 17)], 132, 68)).toBe(4)
    expect(barUnit([], 132, 68)).toBe(8)
  })
})
