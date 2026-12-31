import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { SEED_EXERCISES } from './seedExercises'
import type { Exercise, SetEntry, Workout } from './types'
import { openWorkoutStore } from './workouts'

// Part 6, first sign-in: the merge of this phone's exercises and workouts with the account's
// is decided and written in one transaction, so nothing saved meanwhile is lost.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const K = '2026-12-29'
const set = (id: string, kg: number): SetEntry => ({ id, kg, reps: 5, at: 1000 })
const workout = (date: string, exerciseId: string, sets: SetEntry[], updatedAt: number): Workout => ({ date, items: [{ exerciseId, sets }], updatedAt })
const CURSORS = { workouts: '2026-12-30T10:00:00.000001+00:00', exercises: '2026-12-30T10:00:00.000002+00:00' }

describe('writing a first sign-in merge', () => {
  it('writes what the merge decided, with its outbox and cursors, and keeps a copy from before', async () => {
    const s = await openWorkoutStore()
    await s.save(workout('2026-12-01', 'squat', [set('a', 100)], 10), null, ['squat'])
    const theirs = workout(K, 'bench-press', [set('b', 60)], 20)
    const zercher: Exercise = { id: 'x-zercher', name: 'Zercher squat', types: [], area: 'legs', step: 2.5, lastUsedAt: null, updatedAt: 30 }
    await s.mergeIn((local) => ({ exercises: [...local.exercises, zercher], workouts: [...local.workouts, theirs], outbox: [{ key: 'workout:2026-12-01', at: 5 }] }), CURSORS, 'BEFORE', null)
    expect(await s.load(K)).toEqual(theirs)
    expect(await s.topSet('bench-press', K)).toMatchObject({ kg: 60 })
    expect(s.exercise('x-zercher')).toEqual(zercher)
    expect((await s.pending()).map((p) => p.key)).toEqual(['workout:2026-12-01'])
    expect(await s.cursor('workouts')).toBe(CURSORS.workouts)
    expect(await s.cursor('exercises')).toBe(CURSORS.exercises)
    expect(await s.beforeMerge()).toBe('BEFORE')
  })

  it('decides from the phone as it is when writing: a set saved while the account was received is in it', async () => {
    const s = await openWorkoutStore()
    const mine = workout(K, 'squat', [set('a', 100)], 10)
    void s.save(mine, null, ['squat'])
    let seen: Workout[] = []
    await s.mergeIn(
      (local) => {
        seen = local.workouts
        return { ...local, outbox: [] }
      },
      CURSORS,
      'BEFORE',
      null,
    )
    expect(seen).toEqual([mine])
    expect(await s.load(K)).toEqual(mine)
  })

  it("leaves the workout open on screen alone, and holds the account's version for when it closes", async () => {
    const s = await openWorkoutStore()
    const mine = workout(K, 'squat', [set('a', 100)], 10)
    await s.save(mine, null, ['squat'])
    const theirs = workout(K, 'squat', [set('a', 100), set('b', 105)], 20)
    await s.mergeIn((local) => ({ exercises: local.exercises, workouts: [theirs], outbox: [] }), CURSORS, 'BEFORE', K)
    expect(await s.load(K)).toEqual(mine)
    // Still waiting to be sent, as it was.
    expect((await s.pending()).map((p) => p.key)).toContain(`workout:${K}`)
    expect(await s.releaseHeld(K)).toEqual([K])
    expect((await s.load(K))!.items[0].sets.map((x) => x.id)).toEqual(['a', 'b'])
  })

  it("forgets what was waiting before: the merge's outbox is the whole outbox", async () => {
    const s = await openWorkoutStore()
    await s.remove('2026-11-01', 5)
    await s.mergeIn((local) => ({ ...local, outbox: [] }), CURSORS, 'BEFORE', null)
    expect(await s.pending()).toEqual([])
  })

  it("keeps the first copy when a merge didn't finish, so a second try can't replace it with a half-merged phone", async () => {
    const s = await openWorkoutStore()
    const keep = (local: { exercises: Exercise[]; workouts: Workout[] }) => ({ ...local, outbox: [] })
    await s.mergeIn(keep, CURSORS, 'FIRST', null)
    await s.mergeIn(keep, CURSORS, 'SECOND', null)
    expect(await s.beforeMerge()).toBe('FIRST')
    await s.finishMerge()
    await s.mergeIn(keep, CURSORS, 'THIRD', null)
    expect(await s.beforeMerge()).toBe('THIRD')
  })

  it('a phone replaced by another account keeps the built-in exercises', async () => {
    const s = await openWorkoutStore()
    await s.mergeIn(() => ({ exercises: [], workouts: [], outbox: [] }), CURSORS, 'BEFORE', null)
    expect(s.exercises().map((e) => e.id).sort()).toEqual(SEED_EXERCISES.map((e) => e.id).sort())
  })
})

describe('forgetting the account', () => {
  it('empties the outbox and the cursors, and keeps the training', async () => {
    const s = await openWorkoutStore()
    const w = workout(K, 'squat', [set('a', 100)], 10)
    await s.save(w, null, ['squat'])
    await s.mergeIn((local) => ({ ...local, outbox: [{ key: `workout:${K}`, at: 1 }] }), CURSORS, 'BEFORE', null)
    await s.forgetSync()
    expect(await s.pending()).toEqual([])
    expect(await s.cursor('workouts')).toBeNull()
    expect(await s.cursor('exercises')).toBeNull()
    expect(await s.load(K)).toEqual(w)
  })
})
