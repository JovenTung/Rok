import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import { STORE_KEY } from './days'
import { createRepository } from './repository'
import type { DayStore } from './types'

// Part 6: changes to days, plates and the name are noted in an outbox kept inside the day
// store itself, so the change and its note are always saved by the same write.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const K = '2026-12-29'

function setup(storage = new MemoryStorage()) {
  const pending: (() => void)[] = []
  const repo = createRepository(storage, (fn) => pending.push(fn))
  const runFrame = () => pending.splice(0).forEach((fn) => fn())
  const saved = () => JSON.parse(storage.getItem(STORE_KEY)!) as DayStore
  return { storage, repo, runFrame, saved }
}

describe('outbox for days, plates and the name', () => {
  it('logging a day notes it, in the same write as the day', () => {
    const { repo, runFrame, saved, storage } = setup()
    repo.tapGym(K, 'upper')
    runFrame()
    expect(storage.writes).toBe(1)
    expect(saved().days[K].gym).toBe('upper')
    expect(saved().sync?.outbox[`day:${K}`]).toBeGreaterThan(0)
  })
  it('clearing a day notes it too, so the clear can be sent', () => {
    const { repo, runFrame, saved } = setup()
    repo.tapGym(K, 'upper')
    runFrame()
    const first = saved().sync!.outbox[`day:${K}`]
    repo.tapGym(K, 'upper')
    runFrame()
    expect(saved().days[K]).toBeUndefined()
    expect(saved().sync!.outbox[`day:${K}`]).toBeGreaterThan(first)
  })
  it('bouldering is a change to the day', () => {
    const { repo } = setup()
    repo.toggleBoulder(K)
    expect(repo.getDays().sync?.outbox[`day:${K}`]).toBeGreaterThan(0)
  })
  it('plate edits note the plates and when they changed', () => {
    const { repo } = setup()
    repo.renamePlate('upper', 'Top')
    const sync = repo.getDays().sync!
    expect(sync.outbox.plates).toBeGreaterThan(0)
    expect(sync.platesAt).toBeGreaterThan(0)
  })
  it('choosing a split notes the plates', () => {
    const { repo } = setup()
    repo.chooseSplit(1)
    expect(repo.getDays().sync?.outbox.plates).toBeGreaterThan(0)
  })
  it('the name is noted; the theme and the split choice are not', () => {
    const { repo } = setup()
    repo.setThemeSetting('dark')
    repo.markSplitChosen()
    expect(repo.getDays().sync?.outbox ?? {}).toEqual({})
    repo.setName('Jo')
    expect(Object.keys(repo.getDays().sync!.outbox)).toEqual(['name'])
  })
  it('only the day that changed is noted', () => {
    const { repo } = setup()
    repo.tapGym('2026-12-01', 'upper')
    repo.tapGym('2026-12-02', 'lower')
    const at = repo.getDays().sync!.outbox
    repo.tapGym('2026-12-02', 'gym')
    const next = repo.getDays().sync!.outbox
    expect(next['day:2026-12-01']).toBe(at['day:2026-12-01'])
    expect(next['day:2026-12-02']).toBeGreaterThan(at['day:2026-12-02'])
  })
  it('logging sets on an imported day notes the day, now logged by hand', async () => {
    const { repo } = setup()
    await repo.importStrong({ days: { [K]: { gym: 'upper', boulder: false, source: 'strong', updatedAt: 5 } }, workouts: [], exercises: [] })
    const at = repo.getDays().sync!.outbox[`day:${K}`]
    expect(at).toBeGreaterThan(0)
    await repo.saveWorkout({ date: K, items: [{ exerciseId: 'bench-press', sets: [{ id: 's1', kg: 60, reps: 8, at: 9 }] }], updatedAt: 9 }, 'upper', ['bench-press'])
    expect(repo.getDays().days[K].source).toBe('manual')
    expect(repo.getDays().sync!.outbox[`day:${K}`]).toBeGreaterThan(at)
  })
  it('the outbox comes back after the app is closed', () => {
    const { repo, runFrame, storage } = setup()
    repo.tapGym(K, 'upper')
    runFrame()
    const at = repo.getDays().sync?.outbox[`day:${K}`]
    expect(at).toBeGreaterThan(0)
    expect(setup(storage).repo.getDays().sync?.outbox[`day:${K}`]).toBe(at)
  })
})
