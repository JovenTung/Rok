import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackup, restoreBackup } from '../storage/backup'
import { backupText } from '../storage/exportFile'
import { createRepository, type Repository } from '../storage/repository'
import type { SetEntry, Workout } from '../storage/types'
import { openWorkoutStore } from '../storage/workouts'
import { MemoryStorage } from '../test/memoryStorage'
import { createAccount } from './account'
import { fakeAccounts, fakeOnline, type FakeAccounts } from './fakeOnline'
import { createFakeServer } from './fakeServer'
import { AccountGone, SessionEnded } from './types'

// Signing in, the first-sign-in merge, signing out and deleting the account, with real
// phone storage on each side and fake Supabase accounts (PRD-next Part 6).

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

let phones = 0
function phone(accounts: FakeAccounts) {
  const storage = new MemoryStorage()
  const db = `account-phone${++phones}`
  const repo = createRepository(storage, (fn) => fn(), () => openWorkoutStore(db))
  const online = fakeOnline(accounts)
  const account = createAccount({ online, repo, exportText: async () => JSON.stringify(repo.getDays()) })
  const signIn = async (email: string) => {
    expect(await account.sendCode(email)).toBe('sent')
    return account.verifyCode(email, '123456')
  }
  return { storage, repo, online, account, signIn }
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
const setup = () => fakeAccounts(createFakeServer(Date.now() + 60_000))

describe('first sign-in', () => {
  it('receives the account, merges, links the phone, and the next sync sends what the phone adds', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(0)
    await log(a.repo, '2026-12-29', 'upper', { 'bench-press': [set(60, 8)] })
    expect(await a.signIn('me@example.com')).toBe('done')
    const sync = a.repo.getDays().sync!
    expect(sync).toMatchObject({ owner: 'user-1', email: 'me@example.com', signedIn: true })
    await a.account.sync()
    expect(accounts.server.rows('user-1', 'days').map((r) => r.date)).toEqual(['2026-12-29'])
    expect(accounts.server.rows('user-1', 'workouts')).toHaveLength(1)
    expect(a.repo.getDays().sync!.backedUpAt).toBeGreaterThan(0)
    expect(await a.account.waiting()).toBe(0)
  })

  it('on a second phone, brings the training, plates and name over, and closes the split chooser', async () => {
    const accounts = setup()
    const a = phone(accounts)
    a.repo.chooseSplit(1)
    a.repo.setName('Joven')
    await log(a.repo, '2026-12-29', a.repo.getDays().types[0].id, { 'bench-press': [set(60, 8), set(62.5, 6)] })
    await a.signIn('me@example.com')
    await a.account.sync()

    const b = phone(accounts)
    expect(b.repo.getDays().settings.splitChosen).toBe(false)
    expect(await b.signIn('me@example.com')).toBe('done')
    expect(b.repo.getDays().days['2026-12-29']).toEqual(a.repo.getDays().days['2026-12-29'])
    expect(b.repo.getDays().types.map((t) => t.name)).toEqual(a.repo.getDays().types.map((t) => t.name))
    expect(b.repo.getDays().settings).toMatchObject({ splitChosen: true, name: 'Joven' })
    expect(b.repo.getSetCounts()['2026-12-29']).toEqual([1, 2])
    expect((await (await b.repo.workouts()).load('2026-12-29'))?.items[0].sets).toHaveLength(2)
  })

  it('a merge that fails on the network leaves the phone as it was, and signed out', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    const before = JSON.stringify(a.repo.getDays())
    accounts.server.failNext(1, 'before')
    expect(await a.signIn('me@example.com')).toBe('failed')
    expect(JSON.stringify(a.repo.getDays())).toBe(before)
    expect(a.online.session).toBeNull()
    expect((await (await a.repo.workouts()).load('2026-12-29'))?.items[0].exerciseId).toBe('squat')
  })

  it('a day logged while the account was being received is kept, and sent', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.signIn('me@example.com')
    await log(a.repo, '2026-12-20', 'upper', { squat: [set(100, 5)] })
    await a.account.sync()
    const b = phone(accounts)
    const pull = b.online.server.pull
    let tapped = false
    b.online.server.pull = async (...args) => {
      if (!tapped) b.repo.tapGym('2026-12-30', 'lower')
      tapped = true
      return pull(...args)
    }
    expect(await b.signIn('me@example.com')).toBe('done')
    b.online.server.pull = pull
    expect(Object.keys(b.repo.getDays().days).sort()).toEqual(['2026-12-20', '2026-12-30'])
    await b.account.sync()
    expect(accounts.server.rows('user-1', 'days').map((r) => r.date).sort()).toEqual(['2026-12-20', '2026-12-30'])
  })
})

describe('signing in again, and other accounts', () => {
  it('a backup restored while signed out never deletes what is online: signing in again merges', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-11-01', 'upper', { squat: [set(100, 5)] })
    const store = await a.repo.workouts()
    const old = backupText(a.repo.getDays(), { exercises: store.exercises(), workouts: [(await store.load('2026-11-01'))!] }, Date.now())
    await a.signIn('me@example.com')
    await a.account.sync()
    // The other phone logs a day; this one receives it, then signs out and restores the old file.
    const b = phone(accounts)
    await b.signIn('me@example.com')
    await log(b.repo, '2026-12-29', 'upper', { 'bench-press': [set(60, 8)] })
    await b.account.sync()
    await a.account.sync()
    await a.account.signOut()
    await restoreBackup(a.repo, parseBackup(old)!)
    expect(a.repo.getDays().days['2026-12-29']).toBeUndefined()

    expect(await a.signIn('me@example.com')).toBe('done')
    await a.account.sync()
    expect(accounts.server.rows('user-1', 'days').map((r) => [r.date, r.gym])).toEqual([
      ['2026-11-01', 'upper'],
      ['2026-12-29', 'upper'],
    ])
    expect(accounts.server.rows('user-1', 'workouts').map((r) => r.items !== null)).toEqual([true, true])
    expect(a.repo.getDays().days['2026-12-29']?.gym).toBe('upper')
    expect((await store.load('2026-12-29'))?.items[0].sets).toHaveLength(1)
  })

  it('the same account again just carries on, sending what was logged while signed out', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.signIn('me@example.com')
    await a.account.signOut()
    expect(a.repo.getDays().sync).toMatchObject({ owner: 'user-1', email: 'me@example.com', signedIn: false })
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    expect(await a.signIn('me@example.com')).toBe('done')
    await a.account.sync()
    expect(accounts.server.rows('user-1', 'days')).toHaveLength(1)
  })

  it('another account asks first; No signs it out and leaves everything as it was', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.signOut()
    const before = JSON.stringify(a.repo.getDays())
    expect(await a.signIn('someone@example.com')).toBe('other-account')
    await a.account.keepMine()
    expect(a.online.session).toBeNull()
    expect(JSON.stringify(a.repo.getDays())).toBe(before)
    expect(accounts.server.rows('user-2', 'days')).toEqual([])
  })

  it("another account, Yes: this phone gets that account's training and nothing of the old one", async () => {
    const accounts = setup()
    const other = phone(accounts)
    await log(other.repo, '2026-12-01', 'lower', { 'deadlift': [set(140, 3)] })
    await other.signIn('someone@example.com')
    await other.account.sync()

    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.sync()
    await a.account.signOut()
    expect(await a.signIn('someone@example.com')).toBe('other-account')
    expect(await a.account.replaceWithAccount()).toBe('done')
    expect(Object.keys(a.repo.getDays().days)).toEqual(['2026-12-01'])
    expect(a.repo.getDays().sync).toMatchObject({ owner: 'user-1', email: 'someone@example.com', signedIn: true })
    expect(await (await a.repo.workouts()).load('2026-12-29')).toBeNull()
    expect(a.repo.getSetCounts()).toEqual({ '2026-12-01': [1, 1] })
    await a.account.sync()
    expect(accounts.server.rows('user-1', 'days').map((r) => r.date)).toEqual(['2026-12-01'])
    // The old account still has its own.
    expect(accounts.server.rows('user-2', 'days').map((r) => r.date)).toEqual(['2026-12-29'])
  })

  it('the same email after its account was deleted elsewhere merges into the new account instead of asking', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.sync()
    await a.account.signOut()
    accounts.deleteAccount('me@example.com')
    expect(await a.signIn('me@example.com')).toBe('done')
    expect(a.repo.getDays().sync!.owner).toBe('user-2')
    await a.account.sync()
    expect(accounts.server.rows('user-2', 'days').map((r) => r.date)).toEqual(['2026-12-29'])
  })
})

describe('every sync checks the account', () => {
  it("another account's session never sends this phone's training", async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    // As if the app closed while "belongs to another account" was showing.
    await a.online.verifyCode('someone@example.com', '123456')
    await expect(a.account.sync()).rejects.toBeInstanceOf(SessionEnded)
    expect(accounts.server.rows('user-2', 'days')).toEqual([])
    expect(a.online.session).toBeNull()
    expect(a.repo.getDays().sync).toMatchObject({ owner: 'user-1', signedIn: true })
  })

  it('an account deleted on another phone: training stays, the old account is forgotten, and signing in again merges', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.sync()
    accounts.deleteAccount('me@example.com')
    await expect(a.account.sync()).rejects.toBeInstanceOf(AccountGone)
    const sync = a.repo.getDays().sync!
    expect(sync.owner).toBeUndefined()
    expect(sync).toMatchObject({ email: 'me@example.com', signedIn: true })
    expect(a.online.session).toBeNull()
    expect(a.repo.getDays().days['2026-12-29']?.gym).toBe('upper')
    expect(await a.signIn('me@example.com')).toBe('done')
    await a.account.sync()
    expect(accounts.server.rows('user-2', 'workouts')).toHaveLength(1)
  })

  it('the name goes with the account and reaches the other phone', async () => {
    const accounts = setup()
    const a = phone(accounts)
    const b = phone(accounts)
    await a.signIn('me@example.com')
    await b.signIn('me@example.com')
    a.repo.setName('Jo')
    await a.account.sync()
    expect(a.repo.getDays().sync!.outbox.name).toBeUndefined()
    await b.account.sync()
    expect(b.repo.getDays().settings.name).toBe('Jo')
  })
})

describe('signing out and deleting the account', () => {
  it('signing out keeps the training and the waiting changes on the phone', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.signIn('me@example.com')
    a.online.offline = true
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    // The day, the workout, and the exercise it was logged with.
    expect(await a.account.waiting()).toBe(3)
    a.online.offline = false
    await a.account.signOut()
    expect(a.online.session).toBeNull()
    expect(a.repo.getDays().days['2026-12-29']?.gym).toBe('upper')
    expect(await a.account.waiting()).toBe(3)
  })

  it('deleting the account removes it online, empties both outboxes and keeps the training', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.sync()
    await log(a.repo, '2026-12-30', 'lower', { squat: [set(100, 5)] })
    expect(await a.account.deleteAccount(false)).toBe('done')
    expect(accounts.server.rows('user-1', 'days')).toEqual([])
    expect(await a.account.waiting()).toBe(0)
    expect(a.repo.getDays().sync!.owner).toBeUndefined()
    expect(a.repo.getDays().sync!.signedIn).toBeUndefined()
    expect(Object.keys(a.repo.getDays().days).sort()).toEqual(['2026-12-29', '2026-12-30'])
  })

  it('deleting with "also from this phone" empties the phone too', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    expect(await a.account.deleteAccount(true)).toBe('done')
    expect(a.repo.getDays().days).toEqual({})
    expect(await (await a.repo.workouts()).load('2026-12-29')).toBeNull()
  })

  it('deleting an account already deleted on another phone counts as done', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await a.signIn('me@example.com')
    accounts.deleteAccount('me@example.com')
    expect(await a.account.deleteAccount(false)).toBe('done')
    expect(a.repo.getDays().sync!.owner).toBeUndefined()
  })

  it('once this phone has found the account deleted elsewhere, deleting it here just finishes, also from this phone', async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    await a.account.sync()
    accounts.deleteAccount('me@example.com')
    await expect(a.account.sync()).rejects.toBeInstanceOf(AccountGone)
    expect(await a.account.deleteAccount(true)).toBe('done')
    expect(a.repo.getDays().days).toEqual({})
    expect(a.repo.getDays().sync?.signedIn).toBeUndefined()
    expect(await (await a.repo.workouts()).load('2026-12-29')).toBeNull()
  })

  it("if the account can't be deleted, nothing changes", async () => {
    const accounts = setup()
    const a = phone(accounts)
    await log(a.repo, '2026-12-29', 'upper', { squat: [set(100, 5)] })
    await a.signIn('me@example.com')
    a.online.offline = true
    const before = JSON.stringify(a.repo.getDays())
    expect(await a.account.deleteAccount(true)).toBe('failed')
    expect(JSON.stringify(a.repo.getDays())).toBe(before)
    a.online.offline = false
    await a.account.signOut()
    expect(await a.account.deleteAccount(false)).toBe('signed-out')
  })
})
