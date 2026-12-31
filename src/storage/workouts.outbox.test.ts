import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Exercise, SetEntry, Workout } from './types'
import { openWorkoutStore } from './workouts'

// Part 6: every write that changes a workout or an exercise notes it in the outbox, in the
// same transaction, so sync can never miss a change or send one that wasn't saved.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

let n = 0
const set = (kg: number, reps: number, at = 1000): SetEntry => ({ id: `s${n++}`, kg, reps, at })
const workout = (date: string, items: Record<string, SetEntry[]>, updatedAt = 1): Workout => ({
  date,
  updatedAt,
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})
const keys = async (s: Awaited<ReturnType<typeof openWorkoutStore>>) => (await s.pending()).map((p) => p.key).sort()

describe('outbox', () => {
  it('opens a version 1 database without losing anything, and starts with nothing waiting', async () => {
    const old = await openDB('rok', 1, {
      upgrade(db) {
        db.createObjectStore('exercises', { keyPath: 'id' })
        db.createObjectStore('workouts', { keyPath: 'date' })
        db.createObjectStore('topSets', { keyPath: ['exerciseId', 'date'] }).createIndex('date', 'date')
      },
    })
    const mine: Exercise = { id: 'xhack', name: 'Hack squat', types: ['lower'], area: null, step: 5, lastUsedAt: 9 }
    const w = workout('2026-12-01', { xhack: [set(100, 5)] })
    await old.put('exercises', mine)
    await old.put('workouts', w)
    await old.put('topSets', { exerciseId: 'xhack', date: '2026-12-01', kg: 100, reps: 5 })
    old.close()

    const s = await openWorkoutStore()
    expect(s.exercises()).toEqual([mine])
    expect(await s.load('2026-12-01')).toEqual(w)
    expect(await s.topSet('xhack', '2026-12-01')).toMatchObject({ kg: 100 })
    expect(await s.pending()).toEqual([])
  })

  it('saving a workout notes its day, and each exercise it changed', async () => {
    const s = await openWorkoutStore()
    const w = workout('2026-12-29', { 'bench-press': [set(60, 8)], squat: [] })
    await s.save(w, 'upper', ['bench-press', 'squat'])
    expect(await keys(s)).toEqual(['exercise:bench-press', 'workout:2026-12-29'])
    const waiting = await s.pending()
    expect(waiting.find((p) => p.key === 'workout:2026-12-29')?.record).toEqual(w)
    expect(waiting.find((p) => p.key === 'exercise:bench-press')?.record).toMatchObject({ types: ['upper'], lastUsedAt: 1000 })
  })

  it('removing a day notes it, with nothing left of the workout', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    await s.settle(await s.pending())
    await s.remove('2026-12-29')
    const waiting = await s.pending()
    expect(waiting.map((p) => p.key)).toEqual(['workout:2026-12-29'])
    expect(waiting[0].record).toBeUndefined()
  })

  it('every change to an exercise gets a new stamp and is noted', async () => {
    const s = await openWorkoutStore()
    const stamps: number[] = []
    const note = (e: Exercise | undefined) => stamps.push(e!.updatedAt!)
    const made = s.createExercise('Zercher squat', Date.now())
    note(made)
    note(s.renameExercise(made.id, 'Zercher squat (bar)'))
    note(s.updateExercise(made.id, { step: 5 }))
    s.deleteExercise(made.id)
    note(s.exercise(made.id))
    s.restoreExercise(made.id)
    note(s.exercise(made.id))
    await s.flushed()
    expect(stamps.every((t, i) => i === 0 || t > stamps[i - 1])).toBe(true)
    expect(await keys(s)).toEqual([`exercise:${made.id}`])
    expect((await s.pending())[0].record).toMatchObject({ name: 'Zercher squat (bar)', step: 5, updatedAt: stamps[4] })
  })

  it('combining stamps each day it rewrites and notes it, and both exercises', async () => {
    const s = await openWorkoutStore()
    const a = s.createExercise('Bench', 1)
    await s.save(workout('2026-12-01', { [a.id]: [set(60, 8)] }), 'upper', [a.id])
    await s.save(workout('2026-12-02', { 'bench-press': [set(62.5, 8)] }), 'upper', ['bench-press'])
    await s.settle(await s.pending())
    const before = Date.now()
    await s.combineExercises(a.id, 'bench-press')
    expect(await keys(s)).toEqual(['exercise:bench-press', `exercise:${a.id}`, 'workout:2026-12-01'].sort())
    expect((await s.load('2026-12-01'))!.updatedAt).toBeGreaterThanOrEqual(before)
  })

  it('an import notes every workout and exercise it writes', async () => {
    const s = await openWorkoutStore()
    const mine: Exercise = { id: 'xi1', name: 'Bench Press (Barbell)', types: ['upper'], area: null, step: 2.5, lastUsedAt: 50 }
    await s.importWorkouts([workout('2026-03-02', { xi1: [set(40, 8)] }), workout('2026-03-04', { squat: [set(50, 5)] })], [mine])
    expect(await keys(s)).toEqual(['exercise:xi1', 'workout:2026-03-02', 'workout:2026-03-04'])
  })

  it('settling forgets what was sent, but keeps what changed again while it was on the way', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-28', { 'bench-press': [set(60, 8)] }), 'upper', [])
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8)] }), 'upper', [])
    const sent = await s.pending()
    await s.save(workout('2026-12-29', { 'bench-press': [set(60, 8), set(60, 7)] }), 'upper', [])
    await s.settle(sent)
    expect(await keys(s)).toEqual(['workout:2026-12-29'])
    expect((await s.pending())[0].record).toMatchObject({ items: [{ sets: [{}, {}] }] })
  })

  it('restoring a backup notes everything it writes, and each day it removes', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { 'bench-press': [set(60, 8)] }), 'upper', [])
    await s.settle(await s.pending())
    const mine: Exercise = { id: 'xhack', name: 'Hack squat', types: ['lower'], area: null, step: 5, lastUsedAt: 9 }
    await s.replaceAll([mine], [workout('2026-11-02', { xhack: [set(100, 5)] })])
    expect(await keys(s)).toEqual(['exercise:xhack', 'workout:2026-11-02', 'workout:2026-12-01'])
  })

  it("restoring a backup leaves nothing waiting for an exercise the file doesn't have, since it could never be sent", async () => {
    const s = await openWorkoutStore()
    s.createExercise('Cable fly', 1000)
    s.renameExercise('bench-press', 'Flat bench')
    await s.flushed()
    await s.replaceAll([], [])
    expect(await keys(s)).toEqual([])
  })

  it('tells whoever listens when a change starts waiting, but not when received rows are applied or sent ones settle', async () => {
    const s = await openWorkoutStore()
    let told = 0
    const stop = s.onNote(() => told++)
    await s.save(workout('2026-12-01', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    await Promise.resolve()
    expect(told).toBeGreaterThan(0)
    s.renameExercise('bench-press', 'Bench')
    await s.flushed()
    await Promise.resolve()
    const afterChanges = told
    expect(afterChanges).toBeGreaterThan(1)

    await s.settle(await s.pending())
    await s.applyRemoteWorkouts([{ date: '2026-12-02', workout: workout('2026-12-02', { squat: [set(100, 5)] }, 20), at: 20 }], '2026-12-30T10:00:00.000001+00:00', null)
    await s.applyRemoteExercises([{ id: 'xhack', name: 'Hack squat', types: [], area: null, step: 5, lastUsedAt: 0, updatedAt: 30 }], '2026-12-30T10:00:00.000002+00:00')
    await Promise.resolve()
    expect(told).toBe(afterChanges)

    stop()
    await s.save(workout('2026-12-03', { 'bench-press': [set(60, 8)] }), 'upper', [])
    await Promise.resolve()
    expect(told).toBe(afterChanges)
  })

  it('clearing everything (Delete my training) leaves nothing waiting', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    s.createExercise('Hack squat', 1)
    await s.clearAll()
    expect(await s.pending()).toEqual([])
  })
})
