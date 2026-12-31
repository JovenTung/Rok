import { micros, minusOneMinute } from './rows'
import { BadRows, KEY_COLUMN, type SyncServer, type Table } from './types'

// One sync: send what's waiting, then receive what changed online. The phone's side is
// behind LocalSide, so this file knows nothing about localStorage or IndexedDB.
//
// Sending: up to 200 rows per upsert. A key leaves the outbox only after the server has
// answered, and only if it wasn't changed again while on the way (LocalSide.settle).
// Receiving: rows with synced_at later than a minute before the last one received, in
// pages of 1,000 ordered by (synced_at, key), each page applied together with its cursor.

export interface Pending {
  table: Table
  /** The outbox key, such as 'day:2026-12-30'. */
  key: string
  /** The stamp the entry had when it was read: settle removes it only if still the same. */
  at: number
  row: object
}

export interface LocalSide {
  pending(): Promise<Pending[]>
  settle(sent: readonly Pending[]): Promise<void>
  cursor(table: Table): Promise<string | null>
  /** Applies a page of rows and moves the table's cursor to `cursor`, as one write. */
  apply(table: Table, rows: Record<string, unknown>[], cursor: string): Promise<void>
}

export const TABLES: readonly Table[] = ['plates', 'exercises', 'days', 'workouts']
export const BATCH = 200
/** One request stays under about a megabyte, however many rows that is. */
export const BATCH_CHARS = 1_000_000
export const PAGE = 1000

/** Up to 200 rows and about a megabyte each. */
function batches(rows: Pending[]): Pending[][] {
  const out: Pending[][] = []
  let cur: Pending[] = []
  let size = 0
  for (const p of rows) {
    const n = JSON.stringify(p.row).length + 1
    if (cur.length && (cur.length >= BATCH || size + n > BATCH_CHARS)) {
      out.push(cur)
      cur = []
      size = 0
    }
    cur.push(p)
    size += n
  }
  if (cur.length) out.push(cur)
  return out
}

/**
 * Sends one batch. The database takes a batch whole or not at all, so if it refuses one,
 * the batch is halved until the refused row is found. That row leaves the outbox (sending
 * it again won't help; it stays on the phone) and the others are sent.
 */
async function sendBatch(server: SyncServer, local: LocalSide, table: Table, batch: Pending[]): Promise<number> {
  try {
    await server.upsert(
      table,
      batch.map((p) => p.row),
    )
  } catch (err) {
    if (!(err instanceof BadRows)) throw err
    if (batch.length === 1) {
      console.warn('Rok: the online copy refused', batch[0].key, err.message)
      await local.settle(batch)
      return 0
    }
    const half = Math.ceil(batch.length / 2)
    return (await sendBatch(server, local, table, batch.slice(0, half))) + (await sendBatch(server, local, table, batch.slice(half)))
  }
  await local.settle(batch)
  return batch.length
}

export async function send(server: SyncServer, local: LocalSide): Promise<number> {
  const pending = await local.pending()
  let sent = 0
  for (const table of TABLES) {
    for (const batch of batches(pending.filter((p) => p.table === table))) sent += await sendBatch(server, local, table, batch)
  }
  return sent
}

/** Reads every page of one table after `since`, handing each page to `take` before asking for the next. */
export async function pullPages(server: SyncServer, table: Table, since: string | null, take: (rows: Record<string, unknown>[], last: string) => Promise<void>): Promise<number> {
  let after: { syncedAt: string; key: string } | null = null
  let count = 0
  for (;;) {
    const page = await server.pull(table, since, after, PAGE)
    if (!page.length) return count
    const last = page[page.length - 1]
    await take(page, String(last.synced_at))
    count += page.length
    if (page.length < PAGE) return count
    after = { syncedAt: String(last.synced_at), key: String(last[KEY_COLUMN[table]]) }
  }
}

export async function receive(server: SyncServer, local: LocalSide): Promise<number> {
  let received = 0
  for (const table of TABLES) {
    const was = await local.cursor(table)
    received += await pullPages(server, table, minusOneMinute(was), async (rows, last) => {
      // The overlap can end before the old cursor: keep whichever is later.
      const cursor = was !== null && micros(was) >= micros(last) ? was : last
      await local.apply(table, rows, cursor)
    })
  }
  return received
}

/** Everything the account has, table by table, without applying any of it (first sign-in). */
export async function pullEverything(server: SyncServer): Promise<Record<Table, { rows: Record<string, unknown>[]; cursor: string | null }>> {
  const out = {} as Record<Table, { rows: Record<string, unknown>[]; cursor: string | null }>
  for (const table of TABLES) {
    const rows: Record<string, unknown>[] = []
    let cursor: string | null = null
    await pullPages(server, table, null, async (page, last) => {
      rows.push(...page)
      cursor = last
    })
    out[table] = { rows, cursor }
  }
  return out
}

export async function syncOnce(server: SyncServer, local: LocalSide): Promise<{ sent: number; received: number }> {
  const sent = await send(server, local)
  const received = await receive(server, local)
  return { sent, received }
}
