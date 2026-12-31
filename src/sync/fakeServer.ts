import { micros as parseMicros } from './rows'
import { BadRows, KEY_COLUMN, SessionEnded, type SyncServer, type Table } from './types'

// A stand-in for the Supabase tables in tests. It follows the SQL in
// supabase/migrations/20261230000000_sync.sql: rows belong to one user, an older
// updated_at never replaces a newer one (skipped without an error), updated_at can't be
// in the future, and synced_at is set by the server on every write, in microseconds.
// Reads come back in pages ordered by (synced_at, key), like the real receive.

export type Row = Record<string, unknown> & { updated_at: string; synced_at: string }

export function micros(iso: string): number {
  const us = parseMicros(iso)
  if (Number.isNaN(us)) throw new Error(`Bad time: ${iso}`)
  return us
}

const iso6 = (us: number) => new Date(Math.floor(us / 1000)).toISOString().replace(/\.(\d{3})Z$/, (_, ms) => `.${ms}${String(us % 1000).padStart(3, '0')}+00:00`)

export interface FakeServer {
  /** A client for one signed-in user. */
  as(userId: string): SyncServer
  /** Every row a user has in a table, for checks. */
  rows(userId: string, table: Table): Row[]
  /** The server's clock, in ms. Set it to move time on. */
  now: number
  /** The next `count` calls fail like a dropped connection: 'before' fails without writing, 'after' writes and then fails. */
  failNext(count?: number, when?: 'before' | 'after'): void
  /** Ends a user's sign-in: every later call from them throws SessionEnded. */
  endSession(userId: string): void
  /** Deletes a user and every row they own (delete_account). */
  deleteUser(userId: string): void
  /** Rows the database would refuse (a broken value): a batch with any of them fails whole, like one INSERT. */
  refuse(bad: (row: Record<string, unknown>) => boolean): void
  calls: { upsert: number; pull: number; rows: number }
}

export function createFakeServer(start = Date.UTC(2026, 11, 30, 0, 0)): FakeServer {
  const tables = new Map<string, Map<string, Row>>()
  const ended = new Set<string>()
  let lastSynced = 0
  let failing = 0
  let failWhen: 'before' | 'after' = 'before'
  let refused: (row: Record<string, unknown>) => boolean = () => false

  const server: FakeServer = {
    now: start,
    calls: { upsert: 0, pull: 0, rows: 0 },
    failNext(count = 1, when = 'before') {
      failing = count
      failWhen = when
    },
    endSession: (userId) => void ended.add(userId),
    deleteUser(userId) {
      ended.add(userId)
      for (const k of [...tables.keys()]) if (k.startsWith(`${userId}/`)) tables.delete(k)
    },
    rows: (userId, table) => [...(tables.get(`${userId}/${table}`)?.values() ?? [])],
    refuse(bad) {
      refused = bad
    },
    as(userId) {
      const tableOf = (t: Table) => {
        const id = `${userId}/${t}`
        let m = tables.get(id)
        if (!m) tables.set(id, (m = new Map()))
        return m
      }
      const check = (stage: 'before' | 'after') => {
        if (stage === 'before' && ended.has(userId)) throw new SessionEnded()
        if (failing > 0 && failWhen === stage) {
          failing--
          throw new TypeError('Failed to fetch')
        }
      }
      return {
        async upsert(table, rows) {
          server.calls.upsert++
          check('before')
          if ((rows as Record<string, unknown>[]).some(refused)) throw new BadRows('check constraint')
          const m = tableOf(table)
          for (const raw of rows) {
            const row: Record<string, unknown> = { ...raw }
            if ('user_id' in row || 'synced_at' in row) throw new Error('user_id and synced_at are filled in by the server')
            const key = table === 'plates' ? userId : String(row[KEY_COLUMN[table]])
            // sync_guard: least(updated_at, now()), skip an older update, stamp synced_at.
            const at = Math.min(micros(String(row.updated_at)), server.now * 1000)
            const old = m.get(key)
            if (old && at < micros(old.updated_at)) continue
            lastSynced = Math.max(server.now * 1000, lastSynced + 1)
            m.set(key, { ...row, updated_at: iso6(at), synced_at: iso6(lastSynced) })
            server.calls.rows++
          }
          check('after')
        },
        async pull(table, since, after, limit) {
          server.calls.pull++
          check('before')
          const key = (r: Row) => String(table === 'plates' ? userId : r[KEY_COLUMN[table]])
          const from = since === null ? -Infinity : micros(since)
          const page = [...tableOf(table).values()]
            .filter((r) => micros(r.synced_at) > from)
            .filter((r) => !after || micros(r.synced_at) > micros(after.syncedAt) || (r.synced_at === after.syncedAt && key(r) > after.key))
            .sort((a, b) => micros(a.synced_at) - micros(b.synced_at) || (key(a) < key(b) ? -1 : 1))
            .slice(0, limit)
            .map((r) => ({ ...r }))
          check('after')
          return page
        },
      }
    },
  }
  return server
}
