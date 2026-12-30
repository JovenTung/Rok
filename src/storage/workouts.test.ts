import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SetEntry, Workout } from './types'
import { openWorkoutStore } from './workouts'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

let n = 0
const set = (kg: number, reps: number, at = 1000): SetEntry => ({ id: `s${n++}`, kg, reps, at })
const workout = (date: string, items: Record<string, SetEntry[]>): Workout => ({
  date,
  updatedAt: 1,
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})

describe('workout store', () => {
  it('writes the seed exercises once, and keeps exercises made later', async () => {
    const a = await openWorkoutStore()
    expect(a.exercises()).toHaveLength(42)
    a.createExercise('Hack squat', 5)
    a.close()
    const b = await openWorkoutStore()
    expect(b.exercises()).toHaveLength(43)
    expect(b.exercises().filter((e) => e.name === 'Bench press')).toHaveLength(1)
  })

  it('saves and loads a workout', async () => {
    const s = await openWorkoutStore()
    const w = workout('2026-12-29', { 'bench-press': [set(60, 8), set(62.5, 8)], squat: [] })
    await s.save(w, 'upper', ['bench-press'])
    expect(await s.load('2026-12-29')).toEqual(w)
    expect(await s.load('2026-12-28')).toBeNull()
  })

  it('keeps the top set right after editing or deleting the heaviest set, and after removing the exercise', async () => {
    const s = await openWorkoutStore()
    const top = () => s.topSet('bench-press', '2026-12-29')
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8), set(62.5, 6)] }), 'upper', ['bench-press'])
    expect(await top()).toMatchObject({ kg: 62.5, reps: 6 })
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8), set(55, 6)] }), 'upper', ['bench-press'])
    expect(await top()).toMatchObject({ kg: 60, reps: 8 })
    await s.save(workout('2026-12-29', { 'bench-press': [set(55, 6)] }), 'upper', ['bench-press'])
    expect(await top()).toMatchObject({ kg: 55, reps: 6 })
    await s.save(workout('2026-12-29', {}), 'upper', ['bench-press'])
    expect(await top()).toBeUndefined()
  })

  it('removing a day deletes its workout and its top sets', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8)], squat: [set(80, 5)] }), 'upper', ['bench-press', 'squat'])
    await s.remove('2026-12-29')
    expect(await s.load('2026-12-29')).toBeNull()
    expect(await s.topSet('bench-press', '2026-12-29')).toBeUndefined()
    expect(await s.topSet('squat', '2026-12-29')).toBeUndefined()
  })

  it('tags a logged exercise with the plate and its last use', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8, 111), set(60, 8, 222)], squat: [] }), 'push', ['bench-press', 'squat'])
    await s.save(workout('2026-12-30', { 'bench-press': [set(60, 8, 333)] }), 'upper', ['bench-press'])
    const again = await openWorkoutStore()
    expect(again.exercise('bench-press')).toMatchObject({ types: ['push', 'upper'], lastUsedAt: 333 })
    expect(again.exercise('squat')).toMatchObject({ types: [], lastUsedAt: null })
  })

  it('"last" and "best" look only at earlier days', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { 'bench-press': [set(60, 8), set(60, 7)] }), 'upper', ['bench-press'])
    await s.save(workout('2026-12-15', { 'bench-press': [set(57.5, 8)] }), 'upper', ['bench-press'])
    await s.save(workout('2026-12-29', { 'bench-press': [set(65, 5)] }), 'upper', ['bench-press'])
    await s.save(workout('2026-12-31', { 'bench-press': [set(70, 5)] }), 'upper', ['bench-press'])
    expect(await s.lastBefore('bench-press', '2026-12-29')).toMatchObject({ date: '2026-12-15', sets: [{ kg: 57.5, reps: 8 }] })
    expect(await s.bestBefore('bench-press', '2026-12-29')).toBe(60)
    expect(await s.lastBefore('bench-press', '2026-12-01')).toBeNull()
    expect(await s.bestBefore('bench-press', '2026-12-01')).toBeNull()
    expect(await s.lastBefore('squat', '2026-12-29')).toBeNull()
  })

  it('"last" is the latest earlier workout with the exercise, whatever its plate, with every set in order', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-20', { 'bench-press': [set(60, 8), set(62.5, 6), set(60, 7)] }), 'push', ['bench-press'])
    await s.save(workout('2026-12-27', { squat: [set(100, 5)] }), 'upper', ['squat'])
    await s.save(workout('2026-12-29', { 'bench-press': [set(65, 5)] }), 'upper', ['bench-press'])
    const last = await s.lastBefore('bench-press', '2026-12-29')
    expect(last?.date).toBe('2026-12-20')
    expect(last?.sets.map((x) => [x.kg, x.reps])).toEqual([[60, 8], [62.5, 6], [60, 7]])
    // Editing a day in the past: the workout before that day, not the latest one.
    expect((await s.lastBefore('bench-press', '2026-12-28'))?.date).toBe('2026-12-20')
  })

  it('finds the latest top set of each exercise', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { 'cable-row': [set(45, 10)], 'face-pull': [set(20, 15)] }), 'upper', ['cable-row', 'face-pull'])
    await s.save(workout('2026-12-15', { 'cable-row': [set(50, 10)] }), 'upper', ['cable-row'])
    const top = await s.latestTop(['cable-row', 'face-pull', 'squat'])
    expect(top.get('cable-row')).toMatchObject({ kg: 50, reps: 10 })
    expect(top.get('face-pull')).toMatchObject({ kg: 20, reps: 15 })
    expect(top.has('squat')).toBe(false)
  })

  it('reads every top set from a day on, for the progress screen', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2025-12-31', { squat: [set(80, 5)] }), 'lower', ['squat'])
    await s.save(workout('2026-01-01', { squat: [set(85, 5)], 'bench-press': [set(60, 8), set(62.5, 6)] }), 'upper', ['squat', 'bench-press'])
    await s.save(workout('2026-06-30', { squat: [set(90, 3)] }), 'lower', ['squat'])
    const tops = await s.topSetsSince('2026-01-01')
    expect(tops.map((t) => `${t.date} ${t.exerciseId} ${t.kg}`).sort()).toEqual(['2026-01-01 bench-press 62.5', '2026-01-01 squat 85', '2026-06-30 squat 90'])
  })

  it('counts its writes, so a reader knows when to read again', async () => {
    const s = await openWorkoutStore()
    const start = s.writes()
    await s.save(workout('2026-12-01', { squat: [set(80, 5)] }), 'lower', ['squat'])
    expect(s.writes()).toBe(start + 1)
    // Editing a set's weight leaves the set counts alone, but still counts as a write.
    await s.save(workout('2026-12-01', { squat: [set(85, 5)] }), 'lower', ['squat'])
    await s.remove('2026-12-01')
    await s.replaceAll(s.exercises(), [])
    expect(s.writes()).toBe(start + 4)
  })

  it('creates exercises once by name, and refuses empty or duplicate renames', async () => {
    const s = await openWorkoutStore()
    expect(s.createExercise('bench PRESS', 1).id).toBe('bench-press')
    const hack = s.createExercise('  hack   squat ', 1)
    expect(hack).toMatchObject({ name: 'Hack squat', area: null, step: 2.5, types: [], lastUsedAt: null })
    expect(s.renameExercise(hack.id, 'squat').name).toBe('Hack squat')
    expect(s.renameExercise(hack.id, '   ').name).toBe('Hack squat')
    expect(s.renameExercise(hack.id, 'hack squat (machine)').name).toBe('Hack squat (machine)')
    expect(s.renameExercise('bench-press', 'bench press').name).toBe('Bench press')
    await s.flushed()
    const again = await openWorkoutStore()
    expect(again.exercise(hack.id)?.name).toBe('Hack squat (machine)')
  })

  it('rebuilds the set counts from every workout', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { a: [set(1, 1), set(1, 1)], b: [set(1, 1)], c: [] }), 'upper', ['a', 'b'])
    await s.save(workout('2026-12-02', { c: [] }), 'upper', [])
    expect(await s.allCounts()).toEqual({ '2026-12-01': [2, 3] })
  })

  it('hands over every workout, and replaces everything from a backup with fresh top sets', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    expect((await s.allWorkouts()).map((w) => w.date)).toEqual(['2026-12-01'])

    const mine = { id: 'xhack', name: 'Hack squat', types: ['lower'], area: null, step: 5, lastUsedAt: 9 }
    const bench = { ...s.exercise('bench-press')!, name: 'Flat bench' }
    await s.replaceAll([bench, mine], [workout('2026-11-02', { xhack: [set(100, 5), set(110, 3)] }), workout('2026-11-04', { 'bench-press': [set(50, 5)] })])
    expect(s.exercises().map((e) => e.name).sort()).toEqual(['Flat bench', 'Hack squat'])
    expect((await s.allWorkouts()).map((w) => w.date)).toEqual(['2026-11-02', '2026-11-04'])
    expect(await s.load('2026-12-01')).toBeNull()
    expect(await s.topSet('bench-press', '2026-12-01')).toBeUndefined()
    expect(await s.topSet('xhack', '2026-11-02')).toMatchObject({ kg: 110, reps: 3 })
    expect(await s.bestBefore('bench-press', '2026-12-31')).toBe(50)
    s.close()
    const again = await openWorkoutStore()
    expect(again.exercise('xhack')?.name).toBe('Hack squat')
    expect(again.exercises()).toHaveLength(2)
  })
})
