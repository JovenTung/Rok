import { describe, expect, it } from 'vitest'
import type { Exercise } from '../storage/types'
import { bestNote, canChart, createName, exerciseList, sessionDay, topText } from './list'

const ex = (name: string, lastUsedAt: number | null, deleted = false): Exercise => ({
  id: name.toLowerCase().replace(/ /g, '-'),
  name,
  types: [],
  area: null,
  step: 2.5,
  lastUsedAt,
  ...(deleted ? { deleted: true as const } : {}),
})

const all = [ex('Squat', 50), ex('Bench press', 90), ex('Ab wheel', null), ex('Curl', null), ex('Face pull', 70, true)]

describe('the exercises list', () => {
  it('lists every exercise but the deleted ones, most recently used first, then A to Z', () => {
    expect(exerciseList(all, '').map((e) => e.name)).toEqual(['Bench press', 'Squat', 'Ab wheel', 'Curl'])
  })

  it('filters as you type, anywhere in the name and ignoring case', () => {
    expect(exerciseList(all, ' S').map((e) => e.name)).toEqual(['Bench press', 'Squat'])
    expect(exerciseList(all, 'pull')).toEqual([])
  })

  it('offers a new name to create, unless one already has it', () => {
    expect(createName(all, '  hack   squat ')).toBe('Hack squat')
    expect(createName(all, 'squat')).toBeNull()
    expect(createName(all, '   ')).toBeNull()
    // A deleted exercise's name can be made again; that brings it back.
    expect(createName(all, 'face pull')).toBe('Face pull')
  })

  it('says the latest top set, or Body for body weight', () => {
    expect(topText({ exerciseId: 'a', date: '2026-12-28', kg: 62.5, reps: 8 })).toBe('62.5 kg × 8')
    expect(topText({ exerciseId: 'a', date: '2026-12-28', kg: 0, reps: 12 })).toBe('Body × 12')
    expect(topText(undefined)).toBe('')
  })
})

describe('one exercise', () => {
  it('says when the heaviest set was, with the year only when it is not this year', () => {
    expect(bestNote({ exerciseId: 'a', date: '2026-12-28', kg: 60, reps: 8 }, '2026-12-31')).toBe('8 reps, 28 December')
    expect(bestNote({ exerciseId: 'a', date: '2025-03-02', kg: 60, reps: 1 }, '2026-12-31')).toBe('1 rep, 2 March 2025')
  })

  it('names each session by its day, with the year only when it is not this year', () => {
    expect(sessionDay('2026-12-28', '2026-12-31')).toBe('Mon 28 Dec')
    expect(sessionDay('2025-12-29', '2026-12-31')).toBe('Mon 29 Dec 2025')
  })

  it('offers a chart once the lift has two sessions in the last year', () => {
    const s = (date: string) => ({ date, sets: [] })
    expect(canChart([s('2026-12-28')], '2026-12-31')).toBe(false)
    expect(canChart([s('2026-12-28'), s('2026-02-01')], '2026-12-31')).toBe(true)
    expect(canChart([s('2026-12-28'), s('2025-11-01')], '2026-12-31')).toBe(false)
  })
})
