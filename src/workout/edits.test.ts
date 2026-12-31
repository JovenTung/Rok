import { describe, expect, it } from 'vitest'
import type { Workout } from '../storage/types'
import { addExercise, deleteSet, editSet, logSet, moveExercise, pruneEmpty, removeExercise, restoreItem, restoreSet } from './edits'

const empty: Workout = { date: '2026-12-29', items: [], updatedAt: 0 }

describe('workout edits', () => {
  it('an edit is always later than the version it changes, even if this clock is behind', () => {
    const received: Workout = { date: '2026-12-29', items: [{ exerciseId: 'a', sets: [] }], updatedAt: 5000 }
    expect(logSet(received, 'a', { kg: 20, reps: 10 }, 's1', 4000).updatedAt).toBe(5001)
    expect(moveExercise(addExercise(received, 'b', 4000), 1, 0, 4000).updatedAt).toBe(5002)
  })
  it('adds an exercise once, at the end', () => {
    const w = addExercise(addExercise(empty, 'a', 1), 'b', 2)
    expect(w.items.map((i) => i.exerciseId)).toEqual(['a', 'b'])
    expect(addExercise(w, 'a', 3)).toBe(w)
    expect(w.updatedAt).toBe(2)
  })
  it('logs sets in order without touching the original', () => {
    const w0 = addExercise(empty, 'a', 1)
    const w1 = logSet(w0, 'a', { kg: 60, reps: 8 }, 's1', 10)
    const w2 = logSet(w1, 'a', { kg: 60, reps: 8 }, 's2', 11)
    expect(w0.items[0].sets).toEqual([])
    expect(w2.items[0].sets.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(w2.items[0].sets[1]).toEqual({ id: 's2', kg: 60, reps: 8, at: 11 })
  })
  it('edits a set in place, keeping its id and time', () => {
    const w = logSet(addExercise(empty, 'a', 1), 'a', { kg: 60, reps: 8 }, 's1', 10)
    expect(editSet(w, 'a', 0, { kg: 65, reps: 5 }, 20).items[0].sets[0]).toEqual({ id: 's1', kg: 65, reps: 5, at: 10 })
  })
  it('deletes a set and can put it back where it was', () => {
    let w = addExercise(empty, 'a', 1)
    for (const id of ['s1', 's2', 's3']) w = logSet(w, 'a', { kg: 1, reps: 1 }, id, 2)
    const { workout, removed } = deleteSet(w, 'a', 1, 3)
    expect(workout.items[0].sets.map((s) => s.id)).toEqual(['s1', 's3'])
    expect(restoreSet(workout, 'a', 1, removed, 4).items[0].sets.map((s) => s.id)).toEqual(['s1', 's2', 's3'])
  })
  it('removes an exercise and can put it back where it was', () => {
    let w = empty
    for (const id of ['a', 'b', 'c']) w = addExercise(w, id, 1)
    const { workout, removed, index } = removeExercise(w, 'b', 2)
    expect(workout.items.map((i) => i.exerciseId)).toEqual(['a', 'c'])
    expect(restoreItem(workout, index, removed, 3).items.map((i) => i.exerciseId)).toEqual(['a', 'b', 'c'])
  })
  it('moves an exercise to a new place', () => {
    let w = empty
    for (const id of ['a', 'b', 'c', 'd']) w = addExercise(w, id, 1)
    expect(moveExercise(w, 3, 1, 2).items.map((i) => i.exerciseId)).toEqual(['a', 'd', 'b', 'c'])
    expect(moveExercise(w, 0, 9, 2).items.map((i) => i.exerciseId)).toEqual(['b', 'c', 'd', 'a'])
    expect(moveExercise(w, 2, 2, 2)).toBe(w)
  })
  it('drops exercises without sets when leaving', () => {
    let w = addExercise(addExercise(empty, 'a', 1), 'b', 1)
    w = logSet(w, 'b', { kg: 1, reps: 1 }, 's', 2)
    expect(pruneEmpty(w).items.map((i) => i.exerciseId)).toEqual(['b'])
  })
})
