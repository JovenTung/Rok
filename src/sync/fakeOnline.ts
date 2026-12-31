import type { FakeServer } from './fakeServer'
import { AccountGone, Offline, SessionEnded, type AccountUser, type Online, type SyncServer } from './types'

// A stand-in for Supabase Auth in tests, over fakeServer.ts. Each email is one account,
// with a new id if it was deleted and signs up again; the right code is always 123456.
// One phone's sign-in is one FakeOnline, like one browser's 'rok.auth'.

export interface FakeAccounts {
  server: FakeServer
  /** email → the account's user. */
  users: Map<string, AccountUser>
  deleted: Set<string>
  /** Deletes the account like delete_account on another phone. */
  deleteAccount(email: string): void
}

export function fakeAccounts(server: FakeServer): FakeAccounts {
  let ids = 0
  const accounts: FakeAccounts = {
    server,
    users: new Map(),
    deleted: new Set(),
    deleteAccount(email) {
      const u = accounts.users.get(email)
      if (!u) return
      server.deleteUser(u.id)
      accounts.deleted.add(u.id)
      accounts.users.delete(email)
    },
  }
  const userFor = (email: string) => {
    let u = accounts.users.get(email)
    if (!u) accounts.users.set(email, (u = { id: `user-${++ids}`, email, name: undefined }))
    return u
  }
  ;(accounts as FakeAccounts & { userFor: typeof userFor }).userFor = userFor
  return accounts
}

export interface FakeOnline extends Online {
  /** The account this phone's session belongs to, or null when signed out. */
  session: string | null
  offline: boolean
  calls: { signOut: number; user: number }
}

export function fakeOnline(accounts: FakeAccounts): FakeOnline {
  const userFor = (accounts as FakeAccounts & { userFor: (e: string) => AccountUser }).userFor
  const me = (): AccountUser => {
    if (online.offline) throw new Offline()
    if (online.session === null) throw new SessionEnded()
    if (accounts.deleted.has(online.session)) throw new AccountGone()
    const u = [...accounts.users.values()].find((x) => x.id === online.session)
    if (!u) throw new SessionEnded()
    return u
  }
  const server: SyncServer = {
    upsert(table, rows) {
      if (online.offline) return Promise.reject(new Offline())
      if (online.session === null) return Promise.reject(new SessionEnded())
      return accounts.server.as(online.session).upsert(table, rows)
    },
    pull(table, since, after, limit) {
      if (online.offline) return Promise.reject(new Offline())
      if (online.session === null) return Promise.reject(new SessionEnded())
      return accounts.server.as(online.session).pull(table, since, after, limit)
    },
  }
  const online: FakeOnline = {
    session: null,
    offline: false,
    calls: { signOut: 0, user: 0 },
    server,
    async sendCode() {
      return online.offline ? 'offline' : 'sent'
    },
    async verifyCode(email, code) {
      if (online.offline) return 'offline'
      if (code !== '123456') return 'wrong'
      const u = userFor(email)
      online.session = u.id
      return { ...u }
    },
    async user() {
      online.calls.user++
      return { ...me() }
    },
    async saveName(name) {
      const u = me()
      u.name = name.trim() || undefined
    },
    async signOut() {
      online.calls.signOut++
      online.session = null
    },
    async deleteAccount() {
      const u = me()
      accounts.deleteAccount(u.email)
    },
    sendHidden: () => false,
  }
  return online
}
