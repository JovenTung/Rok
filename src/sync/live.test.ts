import 'fake-indexeddb/auto'
import { GoTrueClient } from '@supabase/auth-js'
import { IDBFactory } from 'fake-indexeddb'
import { loadEnv } from 'vite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createRepository } from '../storage/repository'
import type { SetEntry, Workout } from '../storage/types'
import { openWorkoutStore } from '../storage/workouts'
import { MemoryStorage } from '../test/memoryStorage'
import { createAccount } from './account'
import { AUTH_KEY, createOnline } from './server'

// Against the real Supabase project (PRD-next Part 6, Tests). Runs only when
// .env.test.local (git-ignored) has two confirmed test users:
//   ROK_TEST_EMAIL_A, ROK_TEST_PASSWORD_A, ROK_TEST_EMAIL_B, ROK_TEST_PASSWORD_B
// and .env.local has VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Signing in uses
// the password, as an emailed code can't be read here; everything after that is the app's
// own code. Rows go on days in 2001, which nothing else uses.

const env = loadEnv('test', process.cwd(), '')
const URL = env.VITE_SUPABASE_URL ?? ''
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
const A = { email: env.ROK_TEST_EMAIL_A ?? '', password: env.ROK_TEST_PASSWORD_A ?? '' }
const B = { email: env.ROK_TEST_EMAIL_B ?? '', password: env.ROK_TEST_PASSWORD_B ?? '' }
const live = !!(URL && KEY && A.email && A.password && B.email && B.password)

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

let phones = 0
/** A phone with its own storage and database, signed in to `who` with a password. */
function phone(who: { email: string; password: string }) {
  const storage = new MemoryStorage()
  const repo = createRepository(storage, (fn) => fn(), () => openWorkoutStore(`live-phone${++phones}`))
  const online = createOnline({ url: URL, key: KEY, storage })
  const auth = new GoTrueClient({ url: `${URL}/auth/v1`, headers: { apikey: KEY }, storage, storageKey: AUTH_KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false })
  const withPassword = {
    ...online,
    async verifyCode() {
      const { error } = await auth.signInWithPassword(who)
      if (error) throw error
      return online.user()
    },
  }
  const account = createAccount({ online: withPassword, repo, exportText: async () => JSON.stringify(repo.getDays()) })
  const token = async () => (await auth.getSession()).data.session?.access_token ?? ''
  return { repo, online, account, token, signIn: () => account.verifyCode(who.email, 'password') }
}

const rest = (path: string, token: string, init: RequestInit = {}) =>
  fetch(`${URL}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } })

let n = 0
const set = (kg: number, reps: number): SetEntry => ({ id: `live${Date.now()}${n++}`, kg, reps, at: Date.now() })
const workout = (date: string, items: Record<string, SetEntry[]>): Workout => ({
  date,
  updatedAt: Date.now(),
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})

describe.skipIf(!live)('live Supabase', () => {
  it('one account can neither read nor change another account’s rows', { timeout: 60_000 }, async () => {
    const a = phone(A)
    a.repo.chooseSplit(0)
    a.repo.tapGym('2001-01-03', 'upper')
    expect(await a.signIn()).toBe('done')
    await a.account.sync()
    const aId = a.repo.getDays().sync!.owner!

    const b = phone(B)
    expect(await b.signIn()).toBe('done')
    const bToken = await b.token()
    const read = await rest(`days?select=date,user_id&user_id=eq.${aId}`, bToken)
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual([])
    const change = await rest(`days?user_id=eq.${aId}&date=eq.2001-01-03`, bToken, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ gym: 'lower' }) })
    expect(await change.json()).toEqual([])
    // A row sent with A's id is refused, or kept as B's: either way A never gets it.
    await rest('days', bToken, { method: 'POST', body: JSON.stringify([{ user_id: aId, date: '2001-01-04', gym: 'lower', boulder: false, source: 'manual', updated_at: new Date().toISOString() }]) })

    const aToken = await a.token()
    expect(await (await rest('days?select=date,gym&date=eq.2001-01-03', aToken)).json()).toEqual([{ date: '2001-01-03', gym: 'upper' }])
    expect(await (await rest('days?select=date&date=eq.2001-01-04', aToken)).json()).toEqual([])
  })

  it('a session with sets logged on one phone reaches a second phone signed in to the same account', { timeout: 120_000 }, async () => {
    const first = phone(A)
    first.repo.chooseSplit(0)
    const logged = set(62.5, 8)
    first.repo.tapGym('2001-01-01', 'upper')
    await first.repo.saveWorkout(workout('2001-01-01', { 'bench-press': [set(60, 8), logged] }), 'upper', ['bench-press'])
    expect(await first.signIn()).toBe('done')
    await first.account.sync()
    expect(await first.account.waiting()).toBe(0)

    const second = phone(A)
    expect(await second.signIn()).toBe('done')
    expect(second.repo.getDays().days['2001-01-01']?.gym).toBe('upper')
    const there = await second.repo.loadWorkout('2001-01-01')
    expect(there?.items.find((i) => i.exerciseId === 'bench-press')?.sets.map((s) => s.id)).toContain(logged.id)

    // A cleared day goes the other way too.
    second.repo.tapGym('2001-01-01', 'upper')
    await second.account.sync()
    await first.account.sync()
    expect(first.repo.getDays().days['2001-01-01']).toBeUndefined()
  })
})
