import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import { STORE_KEY } from './days'
import { createRepository } from './repository'
import type { DayLog, DayStore, SessionType } from './types'

// Part 6: what the phone does with days and plates received from the online copy.
// Received changes are applied without being noted for sending back, and each page is
// saved together with its cursor.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const K = '2026-12-29'
const CURSOR = '2026-12-30T10:00:00.123456+00:00'

function setup(storage = new MemoryStorage()) {
  const repo = createRepository(storage, () => {})
  const saved = () => JSON.parse(storage.getItem(STORE_KEY)!) as DayStore
  return { storage, repo, saved }
}
const day = (gym: string | null, at: number, boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: at })

describe('a phone whose clock is behind', () => {
  it('a change made after receiving a newer one is still later than it, so the server keeps it', () => {
    const { repo } = setup()
    const ahead = Date.now() + 120_000
    repo.applyRemoteDays([{ date: K, day: day('push', ahead), at: ahead }], CURSOR)
    repo.tapGym(K, 'pull')
    expect(repo.getDays().days[K].updatedAt).toBeGreaterThan(ahead)
    repo.tapGym('2026-12-28', 'pull')
    expect(repo.getDays().days['2026-12-28'].updatedAt).toBeGreaterThan(ahead)
  })
  it('remembers the newest change received, so it still holds after the app restarts', () => {
    const storage = new MemoryStorage()
    const ahead = Date.now() + 3_600_000
    setup(storage).repo.applyRemoteDays([{ date: K, day: null, at: ahead }], CURSOR)
    const { repo, saved } = setup(storage)
    expect(saved().sync?.seen).toBe(ahead)
    repo.tapGym(K, 'push')
    expect(repo.getDays().days[K].updatedAt).toBeGreaterThan(ahead)
  })
})

describe('days received', () => {
  it('a day not waiting to be sent takes the online version, and is saved with the cursor at once', () => {
    const { repo, saved } = setup()
    const changed = repo.applyRemoteDays([{ date: K, day: day('push', 100), at: 100 }], CURSOR)
    expect(changed).toEqual([K])
    expect(repo.getDays().days[K]).toEqual(day('push', 100))
    expect(saved().days[K]).toEqual(day('push', 100))
    expect(saved().sync?.cursors?.days).toBe(CURSOR)
    expect(saved().sync?.outbox).toEqual({})
  })
  it('a cleared day online clears it here', () => {
    const { repo } = setup()
    repo.applyRemoteDays([{ date: K, day: day('push', 100), at: 100 }], CURSOR)
    repo.applyRemoteDays([{ date: K, day: null, at: 200 }], CURSOR)
    expect(repo.getDays().days[K]).toBeUndefined()
  })
  it('a change made here later than the online one stays, and stays waiting', () => {
    const { repo } = setup()
    repo.tapGym(K, 'upper')
    const mine = repo.getDays().days[K]
    const waiting = repo.getDays().sync!.outbox[`day:${K}`]
    expect(repo.applyRemoteDays([{ date: K, day: day('push', mine.updatedAt - 1), at: mine.updatedAt - 1 }], CURSOR)).toEqual([])
    expect(repo.getDays().days[K]).toBe(mine)
    expect(repo.getDays().sync!.outbox[`day:${K}`]).toBe(waiting)
  })
  it('an online change later than the one waiting here wins, and the one here is no longer sent', () => {
    const { repo } = setup()
    repo.tapGym(K, 'upper')
    const later = repo.getDays().days[K].updatedAt + 1000
    repo.applyRemoteDays([{ date: K, day: day('push', later), at: later }], CURSOR)
    expect(repo.getDays().days[K].gym).toBe('push')
    expect(repo.getDays().sync!.outbox[`day:${K}`]).toBeUndefined()
  })
  it('a day cleared here stays cleared against an older online version', () => {
    const { repo } = setup()
    repo.tapGym(K, 'upper')
    const at = repo.getDays().days[K].updatedAt
    repo.tapGym(K, 'upper')
    repo.applyRemoteDays([{ date: K, day: day('push', at), at }], CURSOR)
    expect(repo.getDays().days[K]).toBeUndefined()
    expect(repo.getDays().sync!.outbox[`day:${K}`]).toBeGreaterThan(at)
  })
  it('the same version coming back changes nothing', () => {
    const { repo } = setup()
    repo.applyRemoteDays([{ date: K, day: day('push', 100), at: 100 }], CURSOR)
    const before = repo.getDays()
    expect(repo.applyRemoteDays([{ date: K, day: day('push', 100), at: 100 }], CURSOR)).toEqual([])
    expect(repo.getDays().days).toBe(before.days)
  })
  it('notifies the calendar', () => {
    const { repo } = setup()
    let n = 0
    repo.subscribe(() => n++)
    repo.applyRemoteDays([{ date: K, day: day('push', 100), at: 100 }], CURSOR)
    expect(n).toBeGreaterThan(0)
  })
})

describe('plates received', () => {
  const push: SessionType = { id: 'push', name: 'Push', colour: 'blue', areas: ['push'], archived: false }
  const pull: SessionType = { id: 'pull', name: 'Pull', colour: 'red', areas: ['pull'], archived: false }

  it('takes the online list when nothing is waiting here', () => {
    const { repo, saved } = setup()
    repo.applyRemotePlates({ types: [push, pull], at: 100 }, CURSOR)
    expect(repo.getDays().types).toEqual([push, pull])
    expect(saved().sync?.cursors?.plates).toBe(CURSOR)
    expect(repo.getDays().sync!.outbox.plates).toBeUndefined()
  })
  it('keeps a later change made here', () => {
    const { repo } = setup()
    repo.renamePlate('upper', 'Top')
    const mine = repo.getDays().types
    repo.applyRemotePlates({ types: [push, pull], at: 1 }, CURSOR)
    expect(repo.getDays().types).toBe(mine)
  })
  it('adds back, archived, a plate a day here still uses, and sends the list back', () => {
    const { repo } = setup()
    repo.tapGym(K, 'lower')
    repo.applyRemoteDays([], CURSOR)
    const sent = repo.getDays().sync!.outbox
    repo.settleOutbox(Object.entries(sent).map(([key, at]) => ({ key, at })))
    repo.applyRemotePlates({ types: [push, pull], at: Date.now() + 60_000 }, CURSOR)
    const types = repo.getDays().types
    expect(types.map((t) => [t.id, t.archived])).toEqual([['push', false], ['pull', false], ['lower', true]])
    expect(repo.getDays().sync!.outbox.plates).toBeGreaterThan(0)
  })
  it('keeps archived plates from online even when no day here uses them yet', () => {
    const { repo } = setup()
    const old: SessionType = { id: 'old', name: 'Old', colour: 'pink', areas: [], archived: true }
    repo.applyRemotePlates({ types: [push, old], at: 100 }, CURSOR)
    expect(repo.getDays().types.map((t) => t.id)).toEqual(['push', 'old'])
  })
})

describe('the name received', () => {
  it('takes the account name unless a change here is waiting', () => {
    const { repo } = setup()
    repo.applyRemoteName('Jo')
    expect(repo.getDays().settings.name).toBe('Jo')
    expect(repo.getDays().sync?.outbox.name).toBeUndefined()
    repo.setName('Joven')
    repo.applyRemoteName('Jo')
    expect(repo.getDays().settings.name).toBe('Joven')
  })
})

describe('settling', () => {
  it('forgets what was sent, but keeps what changed again on the way', () => {
    const { repo, saved } = setup()
    repo.tapGym('2026-12-01', 'upper')
    repo.tapGym('2026-12-02', 'upper')
    const sent = Object.entries(repo.getDays().sync!.outbox).map(([key, at]) => ({ key, at }))
    repo.tapGym('2026-12-02', 'lower')
    repo.settleOutbox(sent)
    expect(Object.keys(repo.getDays().sync!.outbox)).toEqual(['day:2026-12-02'])
    expect(Object.keys(saved().sync!.outbox)).toEqual(['day:2026-12-02'])
  })
})

describe('a first sign-in merge, written', () => {
  it('replaces the days without noting anything, and the set counts come from the merged workouts', async () => {
    const { repo, saved, storage } = setup()
    repo.tapGym(K, 'upper')
    const s = await repo.workouts()
    const w = { date: '2026-12-01', items: [{ exerciseId: 'squat', sets: [{ id: 'a', kg: 100, reps: 5, at: 1 }] }], updatedAt: 5 }
    await s.mergeIn(() => ({ exercises: [], workouts: [w], outbox: [] }), { workouts: null, exercises: null }, 'BEFORE', null)
    const merged: DayStore = { ...repo.getDays(), days: { '2026-12-01': day('upper', 5) }, sync: { outbox: { 'day:2026-12-01': 9 }, owner: 'user-a', email: 'a@example.com', signedIn: true } }
    await repo.adoptMerged(merged)
    expect(repo.getDays()).toEqual(merged)
    expect(saved()).toEqual(merged)
    expect(repo.getSetCounts()).toEqual({ '2026-12-01': [1, 1] })
    expect(JSON.parse(storage.getItem('rok.sets')!)).toEqual({ '2026-12-01': [1, 1] })
  })
  it('knows which workout is open on screen', () => {
    const { repo } = setup()
    expect(repo.openDate()).toBeNull()
    repo.markOpen(K, Date.now())
    expect(repo.openDate()).toBe(K)
  })
})
