import { describe, expect, it } from 'vitest'
import type { DayLog, SetCounts, SetEntry, Workout } from '../storage/types'
import { bestText, countsOf, ctaText, formatKg, lastText, nextSet, setLabel, startingFrom, topSetOf } from './prefill'

const set = (kg: number, reps: number, at = 0): SetEntry => ({ id: `s${kg}-${reps}-${at}`, kg, reps, at })
const day = (gym: string | null): DayLog => ({ gym, boulder: false, source: 'manual', updatedAt: 0 })

describe('nextSet', () => {
  const last = { date: '2026-12-22', sets: [set(60, 8), set(62.5, 6)] }

  it('first set ever: 20 kg × 10', () => {
    expect(nextSet([], null, 'bench-press')).toEqual({ kg: 20, reps: 10 })
  })
  it('first set ever of a bodyweight exercise: Body × 10', () => {
    expect(nextSet([], null, 'pull-up')).toEqual({ kg: 0, reps: 10 })
  })
  it('first set today: the first set from last time', () => {
    expect(nextSet([], last, 'bench-press')).toEqual({ kg: 60, reps: 8 })
  })
  it('later sets: the previous set in this workout', () => {
    expect(nextSet([set(65, 5), set(67.5, 3)], last, 'bench-press')).toEqual({ kg: 67.5, reps: 3 })
  })
  it('after deleting the last set: the set before it, or last time when none is left', () => {
    const today = [set(65, 5), set(67.5, 3)]
    expect(nextSet(today.slice(0, 1), last, 'bench-press')).toEqual({ kg: 65, reps: 5 })
    expect(nextSet([], last, 'bench-press')).toEqual({ kg: 60, reps: 8 })
  })
})

describe('topSetOf', () => {
  it('takes the heaviest set with at least one rep, more reps winning a tie', () => {
    expect(topSetOf([set(60, 8), set(62.5, 6), set(62.5, 7), set(70, 0)])).toEqual({ kg: 62.5, reps: 7 })
  })
  it('is null with no sets, or only sets without reps', () => {
    expect(topSetOf([])).toBeNull()
    expect(topSetOf([set(100, 0)])).toBeNull()
  })
})

describe('texts', () => {
  it('formats weights without trailing zeros, and 0 as Body', () => {
    expect([formatKg(62.5), formatKg(60), formatKg(1.25), formatKg(0)]).toEqual(['62.5', '60', '1.25', 'Body'])
  })
  it('"Last" shows the heaviest weight and the reps done at it', () => {
    expect(lastText({ date: 'x', sets: [set(22.5, 10), set(22.5, 9), set(22.5, 9)] })).toBe('Last 22.5 kg × 10, 9, 9')
    expect(lastText({ date: 'x', sets: [set(60, 8), set(62.5, 8), set(62.5, 7)] })).toBe('Last 62.5 kg × 8, 7')
    expect(lastText({ date: 'x', sets: [set(0, 12), set(0, 10)] })).toBe('Last Body × 12, 10')
    expect(lastText(null)).toBe('First time')
  })
  it('"New best" only when this workout beats every earlier day', () => {
    expect(bestText([set(60, 8), set(62.5, 8)], 60)).toBe('New best, 62.5 kg')
    expect(bestText([set(60, 8)], 60)).toBeNull()
    expect(bestText([set(62.5, 8)], null)).toBeNull() // first time is not a best
    expect(bestText([set(70, 0)], 60)).toBeNull() // no reps, no best
  })
  it('labels a set in full', () => {
    expect(setLabel('Bench press', 1, set(62.5, 8))).toBe('Bench press set 2, 62.5 kilograms, 8 reps')
    expect(setLabel('Pull-up', 0, set(0, 1))).toBe('Pull-up set 1, body weight, 1 rep')
  })
  it('counts exercises with sets, and words the tray button', () => {
    const w: Workout = {
      date: 'x',
      updatedAt: 0,
      items: [
        { exerciseId: 'a', sets: [set(1, 1), set(2, 2), set(3, 3)] },
        { exerciseId: 'b', sets: [set(1, 1), set(2, 2)] },
        { exerciseId: 'c', sets: [] },
      ],
    }
    expect(countsOf(w)).toEqual([2, 5])
    expect(ctaText([2, 5])).toBe('2 exercises, 5 sets')
    expect(ctaText([1, 1])).toBe('1 exercise, 1 set')
  })
})

describe('startingFrom', () => {
  const days = {
    '2026-12-01': day('upper'),
    '2026-12-08': day('upper'),
    '2026-12-10': day('lower'),
    '2026-12-15': day('upper'),
    '2026-12-31': day('upper'),
  }
  const counts: SetCounts = { '2026-12-01': [3, 9], '2026-12-08': [0, 0], '2026-12-10': [4, 12], '2026-12-31': [2, 6] }

  it('lists earlier days on the same plate that have sets, most recent first', () => {
    // 15th: no sets; 8th: none; 31st: later; 10th: another plate.
    expect(startingFrom(days, counts, '2026-12-29', 'upper')).toEqual(['2026-12-01'])
  })
  it('is empty for a plate with no history', () => {
    expect(startingFrom(days, counts, '2026-12-29', 'push')).toEqual([])
  })
})
