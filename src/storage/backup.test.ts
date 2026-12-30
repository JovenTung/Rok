import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import { backupName, backupSummary, backupText, parseBackup, restoreBackup } from './backup'
import { readParts } from './exportFile'
import { STORE_KEY } from './days'
import { createRepository } from './repository'
import type { Workout } from './types'

const K = '2026-12-29'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const fresh = () => {
  const storage = new MemoryStorage()
  return { storage, repo: createRepository(storage, () => {}) }
}

const workout = (date: string, items: Record<string, [number, number][]>): Workout => ({
  date,
  updatedAt: 1,
  items: Object.entries(items).map(([exerciseId, sets]) => ({
    exerciseId,
    sets: sets.map(([kg, reps], i) => ({ id: `${date}${exerciseId}${i}`, kg, reps, at: 1000 + i })),
  })),
})

describe('backup', () => {
  it('is named after the local day', () => {
    expect(backupName('2026-12-30')).toBe('rok-backup-2026-12-30.json')
  })

  it('exports everything and brings it all back: days, plates (archived too), exercises, sets and counts', async () => {
    const a = fresh().repo
    a.tapGym(K, 'upper')
    a.toggleBoulder('2026-12-28')
    a.tapGym('2026-12-27', 'lower')
    a.removePlate('lower')
    const store = await a.workouts()
    const hack = store.createExercise('Hack squat', 5)
    await a.saveWorkout(workout(K, { 'bench-press': [[60, 8], [62.5, 7]], [hack.id]: [[100, 5]] }), 'upper', ['bench-press', hack.id])
    const text = backupText(a.getDays(), await readParts(), 1234)
    const backup = JSON.parse(text)
    expect(backup).toMatchObject({ app: 'rok', backup: 1, exportedAt: 1234 })

    globalThis.indexedDB = new IDBFactory()
    const { repo: b, storage } = fresh()
    const restore = parseBackup(text)!
    expect(backupSummary(restore)).toBe('2 gym days and 1 workout')
    await restoreBackup(b, restore)
    expect(b.getDays()).toEqual(a.getDays())
    expect(b.getDays().types.find((t) => t.id === 'lower')?.archived).toBe(true)
    expect(b.getSetCounts()).toEqual({ [K]: [2, 3] })
    // Written straight away, not after the next frame.
    expect(JSON.parse(storage.getItem(STORE_KEY)!)).toEqual(a.getDays())
    expect(JSON.parse(storage.getItem('rok.sets')!)).toEqual({ [K]: [2, 3] })
    const restored = await b.workouts()
    expect(await restored.load(K)).toEqual(await store.load(K))
    expect(restored.exercise(hack.id)?.name).toBe('Hack squat')
    expect(await restored.bestBefore('bench-press', '2026-12-30')).toBe(62.5)
  })

  it('runs a version 1 backup through the same migration as the app', () => {
    const v1 = { version: 1, days: { [K]: { gym: 'upper', boulder: false, source: 'manual', updatedAt: 1 } }, settings: { theme: 'dark' } }
    const full = parseBackup(JSON.stringify({ app: 'rok', backup: 1, exportedAt: 1, days: v1, exercises: [], workouts: [] }))!
    expect(full.days).toMatchObject({ version: 2, days: v1.days, settings: { theme: 'dark', splitChosen: true } })
    expect(full.days.types.map((t) => t.id)).toEqual(['gym', 'upper', 'lower'])
    // A bare day store (what the app keeps in localStorage) restores the days and leaves workouts alone.
    const bare = parseBackup(JSON.stringify(v1))!
    expect(bare.days).toEqual(full.days)
    expect(bare.workouts).toBeNull()
    expect(backupSummary(bare)).toBe('1 gym day')
  })

  it('refuses anything that is not a Rok backup', () => {
    for (const text of ['hello', '[]', '{}', '{"app":"rok"}', '{"app":"rok","backup":1,"days":{"version":3,"days":{}}}', '{"app":"other","days":{"version":2,"days":{}}}']) {
      expect(parseBackup(text)).toBeNull()
    }
  })

  it('drops broken entries and keeps the rest', () => {
    const r = parseBackup(
      JSON.stringify({
        app: 'rok',
        backup: 1,
        exportedAt: 1,
        days: { version: 2, types: [], days: {}, settings: {} },
        exercises: [{ id: 'a', name: 'Arm thing' }, { name: 'No id' }, { id: 'b', name: 'B', area: 'arms', step: -1, types: ['upper', 3], deleted: true }],
        workouts: [
          workout('2026-12-01', { a: [[20, 10], [20, 0]], zzz: [[1, 1]], squat: [[80, 5]] }),
          workout('yesterday', { a: [[20, 10]] }),
          { date: '2026-12-02', items: [{ exerciseId: 'b', sets: [{ id: 'x', kg: 'heavy', reps: 5, at: 1 }] }] },
        ],
      }),
    )!
    expect(r.exercises!.map((e) => e.id)).toEqual(['a', 'b', 'squat'])
    expect(r.exercises![0]).toEqual({ id: 'a', name: 'Arm thing', types: [], area: null, step: 2.5, lastUsedAt: null })
    expect(r.exercises![1]).toMatchObject({ area: null, step: 2.5, types: ['upper'], deleted: true })
    expect(r.workouts).toHaveLength(1)
    expect(r.workouts![0].items.map((i) => [i.exerciseId, i.sets.length])).toEqual([
      ['a', 1],
      ['squat', 1],
    ])
  })
})
