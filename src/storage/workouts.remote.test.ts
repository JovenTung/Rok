import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Exercise, SetEntry, Workout } from './types'
import { openWorkoutStore } from './workouts'

// Part 6: what the phone does with workouts and exercises received from the online copy.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const K = '2026-12-29'
const C1 = '2026-12-30T10:00:00.000001+00:00'
const C2 = '2026-12-30T10:00:00.000002+00:00'
let n = 0
const set = (kg: number, reps: number): SetEntry => ({ id: `s${n++}`, kg, reps, at: 1000 })
const workout = (date: string, items: Record<string, SetEntry[]>, updatedAt: number): Workout => ({
  date,
  updatedAt,
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})

describe('workouts received', () => {
  it('replaces the one here when nothing is waiting, with fresh top sets, and moves the cursor', async () => {
    const s = await openWorkoutStore()
    await s.save(workout(K, { 'bench-press': [set(60, 8)] }, 10), 'upper', ['bench-press'])
    await s.settle(await s.pending())
    const writes = s.writes()
    const w = workout(K, { squat: [set(100, 5)] }, 20)
    expect(await s.applyRemoteWorkouts([{ date: K, workout: w, at: 20 }], C1, null)).toEqual([K])
    expect(await s.load(K)).toEqual(w)
    expect(await s.topSet('bench-press', K)).toBeUndefined()
    expect(await s.topSet('squat', K)).toMatchObject({ kg: 100 })
    expect(await s.cursor('workouts')).toBe(C1)
    expect(await s.pending()).toEqual([])
    expect(s.writes()).toBeGreaterThan(writes)
  })
  it('a workout removed online is removed here, with its top sets', async () => {
    const s = await openWorkoutStore()
    await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { squat: [set(100, 5)] }, 20), at: 20 }], C1, null)
    await s.applyRemoteWorkouts([{ date: K, workout: null, at: 30 }], C2, null)
    expect(await s.load(K)).toBeNull()
    expect(await s.topSetsSince('2000-01-01')).toEqual([])
  })
  it('a later change waiting here stays and stays waiting; an earlier one gives way and is no longer sent', async () => {
    const s = await openWorkoutStore()
    const mine = workout(K, { 'bench-press': [set(60, 8)] }, 50)
    await s.save(mine, 'upper', [])
    expect(await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { squat: [set(1, 1)] }, 40), at: 40 }], C1, null)).toEqual([])
    expect(await s.load(K)).toEqual(mine)
    expect((await s.pending()).map((p) => p.key)).toEqual([`workout:${K}`])
    const theirs = workout(K, { squat: [set(1, 1)] }, 60)
    await s.applyRemoteWorkouts([{ date: K, workout: theirs, at: 60 }], C2, null)
    expect(await s.load(K)).toEqual(theirs)
    expect(await s.pending()).toEqual([])
  })
  it('a workout removed here stays removed against an older one online', async () => {
    const s = await openWorkoutStore()
    await s.save(workout(K, { 'bench-press': [set(60, 8)] }, 50), 'upper', [])
    await s.remove(K)
    await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { squat: [set(1, 1)] }, 40), at: 40 }], C1, null)
    expect(await s.load(K)).toBeNull()
  })
  it('the workout open on screen is held back, kept if the app closes, and applied when it closes', async () => {
    const s = await openWorkoutStore()
    const w1 = workout(K, { squat: [set(100, 5)] }, 20)
    const w2 = workout(K, { squat: [set(110, 5)] }, 30)
    expect(await s.applyRemoteWorkouts([{ date: K, workout: w2, at: 30 }], C1, K)).toEqual([])
    expect(await s.applyRemoteWorkouts([{ date: K, workout: w1, at: 20 }], C2, K)).toEqual([])
    expect(await s.load(K)).toBeNull()
    expect(await s.cursor('workouts')).toBe(C2)
    s.close()
    const again = await openWorkoutStore()
    expect(await again.releaseHeld(K)).toEqual([K])
    expect(await again.load(K)).toEqual(w2)
    expect(await again.releaseHeld(null)).toEqual([])
  })
  it('a removal counts from when it was made: a workout emptied on leaving gives way to a later change from elsewhere', async () => {
    const s = await openWorkoutStore()
    await s.save(workout(K, { 'bench-press': [] }, 50), 'upper', [])
    await s.remove(K, 50)
    const waiting = await s.pending()
    expect(waiting).toMatchObject([{ key: `workout:${K}`, changedAt: 50, record: undefined }])
    const theirs = workout(K, { squat: [set(100, 5)] }, 60)
    expect(await s.applyRemoteWorkouts([{ date: K, workout: theirs, at: 60 }], C1, null)).toEqual([K])
    expect(await s.load(K)).toEqual(theirs)
  })
  it('sets logged on another phone while the workout was open here are kept, with the ones logged here', async () => {
    const s = await openWorkoutStore()
    const s1: SetEntry = { id: 'a1', kg: 60, reps: 8, at: 100 }
    const s2: SetEntry = { id: 'b2', kg: 62.5, reps: 8, at: 200 }
    const s3: SetEntry = { id: 'a3', kg: 65, reps: 6, at: 300 }
    await s.save(workout(K, { 'bench-press': [s1] }, 50), 'upper', ['bench-press'])
    await s.settle(await s.pending())
    // The other phone had the first set and added one; this phone, with it open, added another.
    await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { 'bench-press': [s1, s2], squat: [{ id: 'b4', kg: 100, reps: 5, at: 250 }] }, 60), at: 60 }], C1, K)
    await s.save(workout(K, { 'bench-press': [s1, s3] }, 70), 'upper', ['bench-press'])
    expect(await s.releaseHeld(K)).toEqual([K])
    const both = (await s.load(K))!
    expect(both.items.map((i) => [i.exerciseId, i.sets.map((x) => x.id)])).toEqual([
      ['bench-press', ['a1', 'b2', 'a3']],
      ['squat', ['b4']],
    ])
    // Later than both, and waiting to be sent, so every phone ends up with all of them.
    expect(both.updatedAt).toBeGreaterThan(70)
    expect((await s.pending()).map((p) => p.key)).toContain(`workout:${K}`)
    expect(await s.topSet('squat', K)).toMatchObject({ kg: 100 })
  })
  it('a workout emptied here and removed on leaving gives way to sets logged elsewhere, even if removed later', async () => {
    const s = await openWorkoutStore()
    await s.save(workout(K, { 'bench-press': [] }, 50), 'upper', [])
    const theirs = workout(K, { squat: [set(100, 5)] }, 60)
    await s.applyRemoteWorkouts([{ date: K, workout: theirs, at: 60 }], C1, K)
    await s.remove(K, 70)
    expect(await s.releaseHeld(K)).toEqual([K])
    expect((await s.load(K))!.items).toEqual(theirs.items)
  })
  it('a set deleted on the other phone stays deleted when nothing new was logged here', async () => {
    const s = await openWorkoutStore()
    const a = set(60, 8)
    const b = set(60, 7)
    await s.save(workout(K, { 'bench-press': [a, b] }, 50), 'upper', ['bench-press'])
    await s.settle(await s.pending())
    const theirs = workout(K, { 'bench-press': [a] }, 60)
    await s.applyRemoteWorkouts([{ date: K, workout: theirs, at: 60 }], C1, K)
    await s.releaseHeld(K)
    expect(await s.load(K)).toEqual(theirs)
    expect(await s.pending()).toEqual([])
  })
  describe("this phone's own copy coming back while the workout is open", () => {
    const s1: SetEntry = { id: 'a1', kg: 60, reps: 8, at: 100 }
    /** Logged s1, sent it, and its own copy came back while the workout was still open. */
    async function echoed(items: Record<string, SetEntry[]> = { 'bench-press': [s1] }) {
      const s = await openWorkoutStore()
      await s.save(workout(K, items, 50), 'upper', Object.keys(items))
      await s.settle(await s.pending())
      await s.applyRemoteWorkouts([{ date: K, workout: workout(K, items, 50), at: 50 }], C1, K)
      return s
    }

    it("doesn't bring back a set deleted here", async () => {
      const s = await echoed()
      const s2: SetEntry = { id: 'a2', kg: 62.5, reps: 8, at: 200 }
      await s.save(workout(K, { 'bench-press': [s2] }, 60), 'upper', ['bench-press'])
      await s.releaseHeld(K)
      expect((await s.load(K))!.items).toEqual([{ exerciseId: 'bench-press', sets: [s2] }])
    })

    it("doesn't bring back a workout emptied here and removed on leaving", async () => {
      const s = await echoed()
      await s.save(workout(K, { 'bench-press': [] }, 60), 'upper', ['bench-press'])
      await s.remove(K, 60)
      await s.releaseHeld(K)
      expect(await s.load(K)).toBeNull()
      expect((await s.pending()).map((p) => p.key)).toEqual([`workout:${K}`])
    })

    it("doesn't bring back a set from before it was opened, deleted first thing", async () => {
      const first = await openWorkoutStore()
      await first.save(workout(K, { 'bench-press': [s1] }, 50), 'upper', ['bench-press'])
      await first.settle(await first.pending())
      await first.releaseHeld(K)
      first.close()
      // Another visit: the workout is opened (loaded) and the set deleted; then the copy
      // sent last time comes back while it's still open.
      const s = await openWorkoutStore()
      await s.load(K)
      await s.save(workout(K, { 'bench-press': [] }, 60), 'upper', ['bench-press'])
      await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { 'bench-press': [s1] }, 50), at: 50 }], C1, K)
      await s.remove(K, 60)
      await s.releaseHeld(K)
      expect(await s.load(K)).toBeNull()
    })

    it('keeps a set logged on another phone, but not one deleted here', async () => {
      const s = await echoed()
      // The other phone had s1 too, and added b2; here s1 was deleted and a3 logged.
      const b2: SetEntry = { id: 'b2', kg: 62.5, reps: 8, at: 200 }
      const a3: SetEntry = { id: 'a3', kg: 65, reps: 6, at: 300 }
      await s.applyRemoteWorkouts([{ date: K, workout: workout(K, { 'bench-press': [s1, b2] }, 70), at: 70 }], C2, K)
      await s.save(workout(K, { 'bench-press': [a3] }, 80), 'upper', ['bench-press'])
      await s.releaseHeld(K)
      expect((await s.load(K))!.items).toEqual([{ exerciseId: 'bench-press', sets: [b2, a3] }])
    })

    it("doesn't undo the tidy-up on leaving, which keeps the last edit's time", async () => {
      const s = await echoed({ 'bench-press': [s1], squat: [] })
      await s.save(workout(K, { 'bench-press': [s1] }, 50), 'upper', ['squat'])
      await s.releaseHeld(K)
      expect((await s.load(K))!.items.map((i) => i.exerciseId)).toEqual(['bench-press'])
      expect((await s.pending()).map((p) => p.key)).toEqual([`workout:${K}`])
    })
  })

  it('the same version again changes nothing', async () => {
    const s = await openWorkoutStore()
    const w = workout(K, { squat: [set(100, 5)] }, 20)
    await s.applyRemoteWorkouts([{ date: K, workout: w, at: 20 }], C1, null)
    expect(await s.applyRemoteWorkouts([{ date: K, workout: w, at: 20 }], C2, null)).toEqual([])
    expect(await s.cursor('workouts')).toBe(C2)
  })
})

describe('exercises received', () => {
  const mine: Exercise = { id: 'x1', name: 'Hack squat', types: ['legs'], area: 'legs', step: 5, lastUsedAt: 9, updatedAt: 100 }
  it('takes the online version when nothing is waiting here, and moves the cursor', async () => {
    const s = await openWorkoutStore()
    expect(await s.applyRemoteExercises([mine], C1)).toEqual(['x1'])
    expect(s.exercise('x1')).toEqual(mine)
    expect(await s.cursor('exercises')).toBe(C1)
    s.close()
    expect((await openWorkoutStore()).exercise('x1')).toEqual(mine)
  })
  it('a deleted exercise online is kept here, marked deleted', async () => {
    const s = await openWorkoutStore()
    await s.applyRemoteExercises([{ ...mine, deleted: true }], C1)
    expect(s.exercise('x1')?.deleted).toBe(true)
  })
  it('a later change waiting here stays; an earlier one gives way', async () => {
    const s = await openWorkoutStore()
    const renamed = s.renameExercise('bench-press', 'Flat bench')
    await s.applyRemoteExercises([{ ...renamed, name: 'Bench', updatedAt: renamed.updatedAt! - 1 }], C1)
    expect(s.exercise('bench-press')?.name).toBe('Flat bench')
    await s.applyRemoteExercises([{ ...renamed, name: 'Bench', updatedAt: renamed.updatedAt! + 1 }], C2)
    expect(s.exercise('bench-press')?.name).toBe('Bench')
    expect(await s.pending()).toEqual([])
  })
})
