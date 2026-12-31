import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createRepository, OPEN_KEY, type Repository } from '../storage/repository'
import type { SetEntry, Workout } from '../storage/types'
import { openWorkoutStore } from '../storage/workouts'
import { MemoryStorage } from '../test/memoryStorage'
import { syncOnce } from './engine'
import { createFakeServer, type FakeServer } from './fakeServer'
import { localSide } from './local'

// The PRD's sync tests, with real phone storage (localStorage and IndexedDB) on each side
// and a fake server that follows the SQL.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

let phones = 0
function phone(server: FakeServer, user = 'u1', storage = new MemoryStorage(), db = `phone${++phones}`) {
  const repo = createRepository(storage, (fn) => fn(), () => openWorkoutStore(db))
  const sync = async () => syncOnce(server.as(user), localSide(repo, await repo.workouts()))
  return { repo, storage, db, sync, reopen: () => phone(server, user, storage, db) }
}

let n = 0
const set = (kg: number, reps: number): SetEntry => ({ id: `s${n++}`, kg, reps, at: Date.now() })
const workout = (date: string, items: Record<string, SetEntry[]>): Workout => ({
  date,
  updatedAt: Date.now(),
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})
async function log(repo: Repository, date: string, plate: string, items: Record<string, SetEntry[]>) {
  repo.tapGym(date, plate)
  await repo.saveWorkout(workout(date, items), plate, Object.keys(items))
}

describe('sync between two phones', () => {
  it('a day with sets, and a new exercise, logged on one phone reach the other', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    const hack = (await a.repo.workouts()).createExercise('Hack squat', Date.now())
    await log(a.repo, '2026-12-29', 'upper', { 'bench-press': [set(60, 8), set(62.5, 6)], [hack.id]: [set(100, 5)] })
    await a.sync()
    await b.sync()
    expect(b.repo.getDays().days['2026-12-29']?.gym).toBe('upper')
    const store = await b.repo.workouts()
    expect((await store.load('2026-12-29'))?.items.map((i) => i.sets.length)).toEqual([2, 1])
    expect(store.exercise(hack.id)?.name).toBe('Hack squat')
    expect(await store.topSet('bench-press', '2026-12-29')).toMatchObject({ kg: 62.5 })
    expect(b.repo.getSetCounts()['2026-12-29']).toEqual([2, 3])
  })

  it('changes made offline on two phones to different days both survive', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    await log(a.repo, '2026-12-28', 'upper', { 'bench-press': [set(60, 8)] })
    await log(b.repo, '2026-12-29', 'lower', { squat: [set(100, 5)] })
    await a.sync()
    await b.sync()
    await a.sync()
    for (const p of [a, b]) {
      expect(Object.keys(p.repo.getDays().days).sort()).toEqual(['2026-12-28', '2026-12-29'])
      const s = await p.repo.workouts()
      expect((await s.load('2026-12-28'))?.items[0].exerciseId).toBe('bench-press')
      expect((await s.load('2026-12-29'))?.items[0].exerciseId).toBe('squat')
    }
  })

  it('a cleared day and a deleted exercise reach the other phone', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    await log(a.repo, '2026-12-29', 'upper', { 'bench-press': [set(60, 8)] })
    await a.sync()
    await b.sync()
    a.repo.tapGym('2026-12-29', 'upper')
    await a.repo.removeWorkout('2026-12-29')
    ;(await a.repo.workouts()).deleteExercise('face-pull')
    await a.sync()
    await b.sync()
    expect(b.repo.getDays().days['2026-12-29']).toBeUndefined()
    expect(await (await b.repo.workouts()).load('2026-12-29')).toBeNull()
    expect(b.repo.getSetCounts()['2026-12-29']).toBeUndefined()
    expect((await b.repo.workouts()).exercise('face-pull')?.deleted).toBe(true)
  })

  it('more than 1,000 days arrive in full', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    const start = new Date(2022, 0, 1)
    for (let i = 0; i < 1200; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
      a.repo.tapGym(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 'gym')
    }
    await a.sync()
    await b.sync()
    expect(Object.keys(b.repo.getDays().days)).toHaveLength(1200)
  })

  it('a change made while a send is on the way is not lost', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    a.repo.tapGym('2026-12-29', 'upper')
    const client = server.as('u1')
    const local = localSide(a.repo, await a.repo.workouts())
    await syncOnce(
      {
        ...client,
        async upsert(table, rows) {
          a.repo.tapGym('2026-12-29', 'lower')
          return client.upsert(table, rows)
        },
      },
      local,
    )
    expect(a.repo.getDays().days['2026-12-29'].gym).toBe('lower')
    await a.sync()
    await b.sync()
    expect(b.repo.getDays().days['2026-12-29'].gym).toBe('lower')
  })

  it('the app closing halfway through a send loses nothing', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    for (let i = 1; i <= 28; i++) await log(a.repo, `2026-11-${String(i).padStart(2, '0')}`, 'upper', { 'bench-press': [set(60, i)] })
    // The connection drops after the server has written the first batch, before the phone hears back.
    server.failNext(1, 'after')
    await expect(a.sync()).rejects.toThrow()
    ;(await a.repo.workouts()).close()
    const again = a.reopen()
    await again.sync()
    const b = phone(server)
    await b.sync()
    expect(Object.keys(b.repo.getDays().days)).toHaveLength(28)
    expect((await (await b.repo.workouts()).allWorkouts()).length).toBe(28)
  })

  it('the network failing at any step leaves the phone untouched, and the next sync finishes the job', async () => {
    for (const when of ['before', 'after'] as const) {
      for (let step = 1; step <= 12; step++) {
        globalThis.indexedDB = new IDBFactory()
        const server = createFakeServer(Date.now() + 60_000)
        const other = phone(server)
        await log(other.repo, '2026-12-01', 'lower', { squat: [set(100, 5)] })
        await other.sync()
        const a = phone(server)
        await log(a.repo, '2026-12-02', 'upper', { 'bench-press': [set(60, 8)] })
        const before = JSON.stringify({ days: a.repo.getDays().days, w: await (await a.repo.workouts()).load('2026-12-02') })
        let calls = 0
        const client = server.as('u1')
        const flaky = {
          upsert: (t: Parameters<typeof client.upsert>[0], r: Parameters<typeof client.upsert>[1]) => (++calls === step && when === 'before' ? Promise.reject(new TypeError('Failed to fetch')) : client.upsert(t, r).then(() => { if (calls === step && when === 'after') throw new TypeError('Failed to fetch') })),
          pull: (...args: Parameters<typeof client.pull>) => (++calls === step && when === 'before' ? Promise.reject(new TypeError('Failed to fetch')) : client.pull(...args).then((rows) => { if (calls === step && when === 'after') throw new TypeError('Failed to fetch'); return rows })),
        }
        await syncOnce(flaky, localSide(a.repo, await a.repo.workouts())).catch(() => {})
        const s = await a.repo.workouts()
        expect(JSON.stringify({ days: Object.fromEntries(Object.entries(a.repo.getDays().days).filter(([k]) => k === '2026-12-02')), w: await s.load('2026-12-02') })).toBe(before)
        await a.sync()
        expect(Object.keys(a.repo.getDays().days).sort()).toEqual(['2026-12-01', '2026-12-02'])
        expect((await s.load('2026-12-01'))?.items[0].exerciseId).toBe('squat')
        await other.sync()
        expect((await (await other.repo.workouts()).load('2026-12-02'))?.items[0].exerciseId).toBe('bench-press')
      }
    }
  })

  it("the workout open on screen isn't replaced; what arrived for it is applied when it closes", async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    const first = set(60, 8)
    await log(a.repo, '2026-12-29', 'upper', { 'bench-press': [first] })
    await a.sync()
    await b.sync()
    b.repo.markOpen('2026-12-29', Date.now())
    expect(b.storage.getItem(OPEN_KEY)).not.toBeNull()
    await a.repo.saveWorkout(workout('2026-12-29', { 'bench-press': [first, set(60, 8)] }), 'upper', ['bench-press'])
    await a.sync()
    await b.sync()
    const s = await b.repo.workouts()
    expect((await s.load('2026-12-29'))?.items[0].sets).toHaveLength(1)
    b.repo.clearOpen()
    expect((await s.load('2026-12-29'))?.items[0].sets).toHaveLength(1)
    await b.repo.releaseHeld('2026-12-29')
    expect((await s.load('2026-12-29'))?.items[0].sets).toHaveLength(2)
    expect(b.repo.getSetCounts()['2026-12-29']).toEqual([1, 2])
  })

  it('leaving a workout that only had empty exercises doesn\'t undo sets logged on the other phone meanwhile', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    b.repo.tapGym('2026-12-29', 'upper')
    const opened = workout('2026-12-29', { 'bench-press': [] })
    b.repo.markOpen('2026-12-29', Date.now())
    await b.repo.saveWorkout(opened, 'upper', [])
    await new Promise((r) => setTimeout(r, 5))
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.sync()
    await b.sync()
    // B leaves: the empty workout isn't kept (counted from its last edit), then what arrived is applied.
    b.repo.clearOpen()
    void b.repo.removeWorkout('2026-12-29', opened.updatedAt)
    await b.repo.releaseHeld('2026-12-29')
    await b.sync()
    await a.sync()
    for (const p of [a, b]) expect((await (await p.repo.workouts()).load('2026-12-29'))?.items[0].exerciseId).toBe('squat')
  })

  it('two phones changing the same workout offline: the later change wins', async () => {
    const server = createFakeServer(Date.now() + 60_000)
    const a = phone(server)
    const b = phone(server)
    await log(a.repo, '2026-12-29', 'upper', { 'bench-press': [set(60, 8)] })
    await new Promise((r) => setTimeout(r, 5))
    await log(b.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.sync()
    await b.sync()
    await a.sync()
    for (const p of [a, b]) expect((await (await p.repo.workouts()).load('2026-12-29'))?.items[0].exerciseId).toBe('squat')
  })
})
