import { describe, expect, it } from 'vitest'
import type { Area, Exercise } from '../storage/types'
import { cleanName, suggestions } from './suggest'

const ex = (id: string, area: Area | null, types: string[] = [], lastUsedAt: number | null = null): Exercise => ({
  id,
  name: id[0].toUpperCase() + id.slice(1).replace(/-/g, ' '),
  types,
  area,
  step: 2.5,
  lastUsedAt,
})

const all = [
  ex('bench-press', 'push', ['upper'], 50),
  ex('cable-row', 'pull', ['upper', 'gym'], 90),
  ex('chest-fly', 'push', ['upper'], 70),
  ex('squat', 'legs', ['lower'], 99),
  ex('overhead-press', 'push'),
  ex('ab-wheel', 'core'),
  ex('my-thing', null),
]
const upper = { id: 'upper', areas: ['push', 'pull', 'core'] as Area[] }
const names = (s: ReturnType<typeof suggestions>) => s.map((x) => (x.kind === 'create' ? `+${x.name}` : x.exercise.id))

describe('suggestions', () => {
  it('lists exercises logged under the plate, most recent first, then ones whose area fits, A to Z', () => {
    expect(names(suggestions(all, upper, new Set(), ''))).toEqual([
      'cable-row',
      'chest-fly',
      'bench-press',
      'ab-wheel',
      'overhead-press',
    ])
  })
  it('leaves out exercises already in the workout', () => {
    expect(names(suggestions(all, upper, new Set(['cable-row', 'ab-wheel']), ''))).toEqual([
      'chest-fly',
      'bench-press',
      'overhead-press',
    ])
  })
  it('a new plate with no areas and no history lists everything, A to Z', () => {
    expect(names(suggestions(all, { id: 'p123', areas: [] }, new Set(), ''))).toEqual([
      'ab-wheel',
      'bench-press',
      'cable-row',
      'chest-fly',
      'my-thing',
      'overhead-press',
      'squat',
    ])
  })
  it('search finds the rest too, keeping the order, and offers to create a new name', () => {
    expect(names(suggestions(all, upper, new Set(), 'S'))).toEqual(['chest-fly', 'bench-press', 'overhead-press', 'squat', '+S'])
    expect(names(suggestions(all, upper, new Set(), '  squat '))).toEqual(['squat'])
    expect(names(suggestions(all, upper, new Set(), 'hack  squat'))).toEqual(['+Hack squat'])
  })
  it('leaves out deleted exercises, and offers their name as a new one, which brings them back', () => {
    const gone = [...all.slice(0, 3), { ...all[3], deleted: true as const }]
    expect(names(suggestions(gone, null, new Set(), 'squat'))).toEqual(['+Squat'])
    expect(names(suggestions(gone, { id: 'p1', areas: [] }, new Set(), ''))).not.toContain('squat')
  })
  it('does not offer to create a name already in the workout', () => {
    expect(names(suggestions(all, upper, new Set(['squat']), 'Squat'))).toEqual([])
  })
})

describe('cleanName', () => {
  it('trims, collapses spaces, starts with a capital and stops at 40 characters', () => {
    expect(cleanName('  hack   squat ')).toBe('Hack squat')
    expect(cleanName('x'.repeat(50))).toHaveLength(40)
    expect(cleanName('   ')).toBe('')
  })
})
