import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRepository } from '../storage/repository'
import type { SetEntry, Workout } from '../storage/types'
import { openWorkoutStore } from '../storage/workouts'
import { MemoryStorage } from '../test/memoryStorage'
import { createController } from './controller'
import { fakeAccounts, fakeOnline, type FakeAccounts, type FakeOnline } from './fakeOnline'
import { createFakeServer } from './fakeServer'
import { AFTER_CHANGE } from './schedule'
import { liveSync } from './status'
import type { Table } from './types'

// When this phone backs up (PRD-next Part 6, "When"): straight away on opening and on
// signing in, 3 seconds after a change, when the connection comes back, and what's
// waiting is sent as the app goes to the background. Timers are fake; IndexedDB isn't.

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  liveSync.set({ failed: false, waiting: 0, ended: false })
})
afterEach(() => {
  vi.useRealTimers()
})

/** One turn of the event loop, and 1 ms (a timer set for 0 ms inside a timer is due 1 ms later). */
async function turn() {
  await vi.advanceTimersByTimeAsync(1)
  await new Promise((r) => setImmediate(r))
}
/** Waits for `cond`, for at most `ms` of the fake clock. */
async function until(cond: () => boolean, ms = 5000) {
  for (let i = 0; i < ms && !cond(); i++) await turn()
  expect(cond()).toBe(true)
}
async function turns(n = 300) {
  for (let i = 0; i < n; i++) await turn()
}

let phones = 0
interface Phone {
  storage: MemoryStorage
  db: string
  online: FakeOnline
}
function phone(accounts: FakeAccounts, from?: Phone) {
  const storage = from?.storage ?? new MemoryStorage()
  const db = from?.db ?? `controller-phone${++phones}`
  const repo = createRepository(storage, (fn) => fn(), () => openWorkoutStore(db))
  const online = from?.online ?? fakeOnline(accounts)
  /** Each send as the app hides: whose rows they are, and whose sign-in was on the phone. */
  const hidden: { owner: string; table: Table; rows: readonly object[]; as: string | null }[] = []
  online.sendHidden = (owner, table, rows) => {
    hidden.push({ owner, table, rows, as: online.session })
    return true
  }
  let connected = true
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
  const win = new EventTarget()
  const c = createController({ online, repo, exportText: async () => '{}', isOnline: () => connected, doc, win, hasSession: () => online.session !== null })
  return {
    storage,
    db,
    repo,
    online,
    c,
    hidden,
    /** Syncs started: each one asks who is signed in first. */
    syncs: () => online.calls.user,
    connect(on: boolean) {
      connected = on
      online.offline = !on
      if (on) win.dispatchEvent(new Event('online'))
    },
    show(state: DocumentVisibilityState) {
      doc.visibilityState = state
      doc.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

let n = 0
const set = (kg: number, reps: number): SetEntry => ({ id: `s${n++}`, kg, reps, at: Date.now() })
const workout = (date: string, items: Record<string, SetEntry[]>): Workout => ({
  date,
  updatedAt: Date.now(),
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})
const setup = () => fakeAccounts(createFakeServer(Date.now() + 60_000))

describe('signing in', () => {
  it('backs up straight away, and stops once nothing is waiting', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    a.repo.tapGym('2026-12-29', 'upper')
    expect(await a.c.verifyCode('me@example.com', '123456')).toBe('done')
    await until(() => accounts.server.rows('user-1', 'days').length === 1, 100)
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    const after = a.syncs()
    await vi.advanceTimersByTimeAsync(10 * AFTER_CHANGE)
    await turns()
    expect(a.syncs()).toBe(after)
    expect(liveSync.get()).toMatchObject({ failed: false, waiting: 0, ended: false })
  })

  it('after the sign-in ended, stops backing up until signed in again', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.online.session = null
    a.show('hidden')
    a.show('visible')
    await until(() => liveSync.get().ended)
    const after = a.syncs()
    a.repo.tapGym('2026-12-29', 'upper')
    await vi.advanceTimersByTimeAsync(2 * AFTER_CHANGE)
    await turns()
    expect(a.syncs()).toBe(after)

    expect(await a.c.verifyCode('me@example.com', '123456')).toBe('done')
    expect(liveSync.get().ended).toBe(false)
    await until(() => accounts.server.rows('user-1', 'days').length === 1, 100)
  })
})

describe('changes', () => {
  it('a logged set or a tapped plate is sent 3 seconds after the last change, once', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    const before = a.syncs()

    a.repo.tapGym('2026-12-29', 'upper')
    await a.repo.saveWorkout(workout('2026-12-29', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    await turns(20)
    await vi.advanceTimersByTimeAsync(AFTER_CHANGE - 100)
    expect(a.syncs()).toBe(before)
    await vi.advanceTimersByTimeAsync(200)
    await until(() => accounts.server.rows('user-1', 'workouts').length === 1)
    expect(accounts.server.rows('user-1', 'days')).toHaveLength(1)
    await turns()
    await vi.advanceTimersByTimeAsync(10 * AFTER_CHANGE)
    await turns()
    expect(a.syncs()).toBe(before + 1)
  })

  it('another set on a day already backed up is sent too, with no plate tapped', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    a.repo.tapGym('2026-12-29', 'upper')
    const first = set(60, 8)
    await a.repo.saveWorkout(workout('2026-12-29', { 'bench-press': [first] }), 'upper', ['bench-press'])
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => accounts.server.rows('user-1', 'workouts').length === 1)
    await until(() => liveSync.get().waiting === 0)

    await a.repo.saveWorkout(workout('2026-12-29', { 'bench-press': [first, set(62.5, 6)] }), 'upper', ['bench-press'])
    await vi.advanceTimersByTimeAsync(AFTER_CHANGE)
    await until(() => (accounts.server.rows('user-1', 'workouts')[0]?.items as unknown[] | undefined)?.length === 1 && JSON.stringify(accounts.server.rows('user-1', 'workouts')[0].items).includes('62.5'), 200)
  })

  it('offline, says the change is waiting; when the connection comes back, sends it', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.connect(false)
    a.repo.tapGym('2026-12-29', 'upper')
    await vi.advanceTimersByTimeAsync(AFTER_CHANGE)
    await until(() => liveSync.get().failed)
    await until(() => liveSync.get().waiting === 1)
    expect(accounts.server.rows('user-1', 'days')).toHaveLength(0)

    a.connect(true)
    await until(() => accounts.server.rows('user-1', 'days').length === 1, 100)
    await until(() => !liveSync.get().failed && liveSync.get().waiting === 0)
  })
})

describe('opening and leaving the app', () => {
  it('on the next launch, a signed-in phone backs up straight away', async () => {
    const accounts = setup()
    const first = phone(accounts)
    await first.c.verifyCode('me@example.com', '123456')
    await until(() => first.repo.getDays().sync?.backedUpAt !== undefined)
    first.repo.tapGym('2026-12-29', 'upper')
    first.repo.flush()

    const again = phone(accounts, first)
    again.c.start()
    await until(() => accounts.server.rows('user-1', 'days').length === 1, 100)
  })

  it('a session left from a sign-in that never finished is signed out, and nothing is sent', async () => {
    const accounts = setup()
    const first = phone(accounts)
    first.online.session = 'user-9'
    const again = phone(accounts, first)
    again.c.start()
    await turns()
    expect(again.online.session).toBeNull()
    expect(again.syncs()).toBe(0)
  })

  it('going to the background sends what is waiting, days first, and still sends it properly later', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.repo.tapGym('2026-12-29', 'upper')
    await a.repo.saveWorkout(workout('2026-12-29', { 'bench-press': [set(60, 8)] }), 'upper', ['bench-press'])
    a.show('hidden')
    await until(() => a.hidden.length >= 2)
    expect(a.hidden.map((h) => h.table)).toEqual(['days', 'workouts', 'exercises'])
    expect(a.hidden.map((h) => h.owner)).toEqual(['user-1', 'user-1', 'user-1'])
    expect(a.hidden[0].rows).toMatchObject([{ date: '2026-12-29', gym: 'upper' }])
    expect(await a.c.waiting()).toBe(3)

    const before = a.syncs()
    a.show('visible')
    await until(() => a.syncs() > before, 100)
    await until(() => accounts.server.rows('user-1', 'workouts').length === 1)
    expect(await a.c.waiting()).toBe(0)
  })
})

describe("another account's sign-in on this phone", () => {
  /** Backed up as me@example.com, then that sign-in ended by itself. */
  async function endedPhone(accounts: FakeAccounts) {
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.online.session = null
    return a
  }

  it("never sends this phone's training with it, even as the app hides", async () => {
    const accounts = setup()
    const a = await endedPhone(accounts)
    a.show('hidden')
    a.show('visible')
    await until(() => liveSync.get().ended)
    a.repo.tapGym('2026-12-29', 'upper')
    expect(await a.c.verifyCode('other@example.com', '123456')).toBe('other-account')
    a.show('hidden')
    await turns(50)
    expect(a.hidden).toEqual([])
  })

  it('while the question is open, coming back to the app keeps that sign-in, so Replace still works', async () => {
    const accounts = setup()
    const first = await endedPhone(accounts)
    first.repo.flush()
    // The app was closed after the sign-in ended: the next launch knows only that it has.
    const again = phone(accounts, first)
    again.c.start()
    await until(() => liveSync.get().ended)
    expect(await again.c.verifyCode('other@example.com', '123456')).toBe('other-account')
    again.show('hidden')
    again.show('visible')
    await turns(100)
    expect(await again.c.replaceWithAccount()).toBe('done')
    expect(again.repo.getDays().sync).toMatchObject({ owner: 'user-2', signedIn: true })
  })
})

describe('signing out', () => {
  it('sends what is waiting first, then says nothing is left', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.repo.tapGym('2026-12-29', 'upper')
    expect(await a.c.beforeSignOut()).toBe(0)
    expect(accounts.server.rows('user-1', 'days')).toHaveLength(1)
    await a.c.signOut()
    expect(a.repo.getDays().sync).toMatchObject({ owner: 'user-1', signedIn: false })
    expect(a.online.session).toBeNull()
  })

  it('offline, says straight away how many changes would stay on this phone', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.c.verifyCode('me@example.com', '123456')
    await until(() => a.repo.getDays().sync?.backedUpAt !== undefined)
    a.connect(false)
    a.repo.tapGym('2026-12-29', 'upper')
    a.repo.tapGym('2026-12-30', 'upper')
    expect(await a.c.beforeSignOut()).toBe(2)
  })
})
