import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackup } from './backup'
import { emptyStore } from './days'
import { backupText, readParts } from './exportFile'
import { openWorkoutStore } from './workouts'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

describe('the export file, read straight from storage', () => {
  it('has every exercise and workout, even ones still being written', async () => {
    const s = await openWorkoutStore()
    s.createExercise('Hack squat', 1)
    void s.save({ date: '2026-12-29', updatedAt: 1, items: [{ exerciseId: 'squat', sets: [{ id: 'a', kg: 80, reps: 5, at: 1 }] }] }, 'lower', ['squat'])
    const parts = await readParts()
    expect(parts.exercises).toHaveLength(43)
    expect(parts.workouts.map((w) => w.date)).toEqual(['2026-12-29'])
    const back = parseBackup(backupText(emptyStore(), parts, 5))!
    expect(back.workouts).toHaveLength(1)
    expect(back.exercises?.some((e) => e.name === 'Hack squat')).toBe(true)
  })

  it('finds nothing on a phone with no database yet, and leaves none behind', async () => {
    expect(await readParts()).toEqual({ exercises: [], workouts: [] })
    // The app still makes its database, with the built-in exercises, afterwards.
    expect((await openWorkoutStore()).exercises()).toHaveLength(42)
  })
})
