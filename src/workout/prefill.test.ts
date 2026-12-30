import { describe, expect, it } from 'vitest'
import type { DayLog, SetCounts, SetEntry, Workout } from '../storage/types'
import { bestText, countsOf, ctaText, formatKg, ghostLabel, nextSet, noteText, setLabel, startingFrom, topSetOf } from './prefill'

const set = (kg: number, reps: number, at = 0): SetEntry => ({ id: `s${kg}-${reps}-${at}`, kg, reps, at })
const day = (gym: string | null): DayLog => ({ gym, boulder: false, source: 'manual', updatedAt: 0 })

describe('nextSet', () => {
  // PRD-next Part 3: the steppers start on the grey plate about to be filled.
  const last = (...sets: SetEntry[]) => ({ date: '2026-12-22', sets })

  it('first set ever: 20 kg × 10', () => {
    expect(nextSet([], null, 'bench-press')).toEqual({ kg: 20, reps: 10 })
  })
  it('first set ever of a bodyweight exercise: Body × 10', () => {
    expect(nextSet([], null, 'pull-up')).toEqual({ kg: 0, reps: 10 })
  })
  it('first set today: the first grey plate', () => {
    expect(nextSet([], last(set(60, 8), set(62.5, 6)), 'bench-press')).toEqual({ kg: 60, reps: 8 })
  })
  it("the PRD's example: last time 60 kg for 8, 8, 7; today's set 1 at 62.5 kg keeps 62.5", () => {
    const l = last(set(60, 8), set(60, 8), set(60, 7))
    expect(nextSet([set(62.5, 8)], l, 'bench-press')).toEqual({ kg: 62.5, reps: 8 })
    expect(nextSet([set(62.5, 8), set(62.5, 8)], l, 'bench-press')).toEqual({ kg: 62.5, reps: 7 })
  })
  it("follows last time's weights while today's match them", () => {
    const l = last(set(60, 8), set(62.5, 6), set(65, 4))
    expect(nextSet([set(60, 8)], l, 'bench-press')).toEqual({ kg: 62.5, reps: 6 })
    expect(nextSet([set(60, 8), set(62.5, 5)], l, 'bench-press')).toEqual({ kg: 65, reps: 4 })
  })
  it('fewer reps than last time still moves on to the next grey plate', () => {
    expect(nextSet([set(60, 6)], last(set(60, 8), set(60, 8)), 'bench-press')).toEqual({ kg: 60, reps: 8 })
  })
  it('more sets than last time: the same numbers as the previous set', () => {
    const l = last(set(60, 8), set(60, 7))
    expect(nextSet([set(60, 8), set(60, 7)], l, 'bench-press')).toEqual({ kg: 60, reps: 7 })
    expect(nextSet([set(60, 8), set(60, 7), set(57.5, 9)], l, 'bench-press')).toEqual({ kg: 57.5, reps: 9 })
  })
  it('with no last time, later sets copy the previous one', () => {
    expect(nextSet([set(65, 5), set(67.5, 3)], null, 'bench-press')).toEqual({ kg: 67.5, reps: 3 })
  })
  it('a bodyweight exercise follows its grey plates at body weight', () => {
    const l = last(set(0, 8), set(0, 7), set(0, 6))
    expect(nextSet([], l, 'pull-up')).toEqual({ kg: 0, reps: 8 })
    expect(nextSet([set(0, 8)], l, 'pull-up')).toEqual({ kg: 0, reps: 7 })
    expect(nextSet([set(5, 8)], l, 'pull-up')).toEqual({ kg: 5, reps: 7 })
  })
  it('after deleting a set, its grey plate is the next one again', () => {
    const l = last(set(60, 8), set(62.5, 6))
    expect(nextSet([set(65, 5)], l, 'bench-press')).toEqual({ kg: 65, reps: 6 })
    expect(nextSet([], l, 'bench-press')).toEqual({ kg: 60, reps: 8 })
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
  it('the note at the right: "New best", "First time" with no last time, otherwise nothing', () => {
    const l = { date: 'x', sets: [set(60, 8)] }
    expect(noteText([set(60, 8), set(62.5, 8)], l, 60)).toBe('New best, 62.5 kg')
    expect(noteText([set(60, 8)], l, 60)).toBeNull()
    expect(noteText([], l, 60)).toBeNull()
    expect(noteText([set(62.5, 8)], null, null)).toBe('First time')
    expect(noteText([], null, null)).toBe('First time')
    expect(noteText([], undefined, undefined)).toBeNull() // still loading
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
  it('labels a grey plate as last time, not logged yet', () => {
    expect(ghostLabel('Bench press', 1, set(60, 8))).toBe('Bench press, last time set 2, 60 kilograms, 8 reps, not logged yet')
    expect(ghostLabel('Pull-up', 0, set(0, 1))).toBe('Pull-up, last time set 1, body weight, 1 rep, not logged yet')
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
