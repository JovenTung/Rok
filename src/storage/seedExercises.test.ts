import { describe, expect, it } from 'vitest'
import { BODYWEIGHT, SEED_EXERCISES } from './seedExercises'

describe('seed exercises', () => {
  it('ships 42 exercises with unique ids and names, and an area each', () => {
    expect(SEED_EXERCISES).toHaveLength(42)
    expect(new Set(SEED_EXERCISES.map((e) => e.id)).size).toBe(42)
    expect(new Set(SEED_EXERCISES.map((e) => e.name.toLowerCase())).size).toBe(42)
    for (const e of SEED_EXERCISES) {
      expect(['push', 'pull', 'legs', 'core']).toContain(e.area)
      expect(e.types).toEqual([])
      expect(e.lastUsedAt).toBeNull()
      expect(e.step).toBeGreaterThan(0)
    }
  })
  it('has the exercises behind the design screens', () => {
    const names = SEED_EXERCISES.map((e) => e.name)
    for (const n of ['Bench press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown', 'Cable row', 'Chest fly', 'Biceps curl', 'Lat pulldown', 'Face pull', 'Squat', 'Romanian deadlift', 'Leg extension', 'Calf raise', 'Leg press', 'Leg curl', 'Hip thrust']) {
      expect(names).toContain(n)
    }
  })
  it('marks bodyweight exercises by id', () => {
    for (const id of BODYWEIGHT) expect(SEED_EXERCISES.some((e) => e.id === id)).toBe(true)
  })
})
