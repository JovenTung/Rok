import { describe, expect, it } from 'vitest'
import { syncOnce, type LocalSide, type Pending } from './engine'
import { createFakeServer } from './fakeServer'
import { micros, serverTime } from './rows'
import type { Table } from './types'

const NOW = Date.UTC(2026, 11, 30, 0, 0)

/** A phone's side kept in memory: an outbox, and what was applied. */
function memoryPhone() {
  const outbox = new Map<string, Pending>()
  const applied: { table: Table; rows: Record<string, unknown>[]; cursor: string }[] = []
  const cursors = new Map<Table, string>()
  const side: LocalSide = {
    pending: async () => [...outbox.values()],
    async settle(sent) {
      for (const p of sent) if (outbox.get(p.key)?.at === p.at) outbox.delete(p.key)
    },
    cursor: async (table) => cursors.get(table) ?? null,
    async apply(table, rows, cursor) {
      applied.push({ table, rows, cursor })
      cursors.set(table, cursor)
    },
  }
  const queueDay = (date: string, at: number, gym = 'push') =>
    outbox.set(`day:${date}`, { table: 'days', key: `day:${date}`, at, row: { date, gym, boulder: false, source: 'manual', updated_at: serverTime(at) } })
  return { side, outbox, applied, cursors, queueDay }
}

const date = (i: number) => {
  const d = new Date(Date.UTC(2020, 0, 1) + i * 86400_000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

describe('sending', () => {
  it('sends in batches of up to 200 rows and empties the outbox', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    for (let i = 0; i < 450; i++) phone.queueDay(date(i), NOW - 1000)
    await syncOnce(server.as('a'), phone.side)
    expect(server.calls.upsert).toBe(3)
    expect(server.rows('a', 'days')).toHaveLength(450)
    expect(phone.outbox.size).toBe(0)
  })
  it('keeps a change made while its row was on the way', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    phone.queueDay('2026-12-29', NOW - 1000, 'push')
    const client = server.as('a')
    const slow = {
      ...client,
      async upsert(table: Table, rows: readonly object[]) {
        phone.queueDay('2026-12-29', NOW - 500, 'pull')
        return client.upsert(table, rows)
      },
    }
    await syncOnce(slow, phone.side).catch(() => {})
    expect(phone.outbox.get('day:2026-12-29')?.at).toBe(NOW - 500)
    await syncOnce(client, phone.side)
    expect(server.rows('a', 'days')[0].gym).toBe('pull')
    expect(phone.outbox.size).toBe(0)
  })
  it('keeps everything waiting when the connection drops before the server writes', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    for (let i = 0; i < 250; i++) phone.queueDay(date(i), NOW - 1000)
    server.failNext(1, 'before')
    await expect(syncOnce(server.as('a'), phone.side)).rejects.toThrow()
    expect(phone.outbox.size).toBe(250)
  })
  it('keeps a batch waiting when the server wrote it but the answer was lost, and sending it again is harmless', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    for (let i = 0; i < 250; i++) phone.queueDay(date(i), NOW - 1000)
    server.failNext(1, 'after')
    await expect(syncOnce(server.as('a'), phone.side)).rejects.toThrow()
    expect(server.rows('a', 'days')).toHaveLength(200)
    expect(phone.outbox.size).toBe(250)
    await syncOnce(server.as('a'), phone.side)
    expect(server.rows('a', 'days')).toHaveLength(250)
    expect(phone.outbox.size).toBe(0)
  })
  it('a row the server refuses is set aside, and the rest of its batch still goes', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    for (let i = 0; i < 250; i++) phone.queueDay(date(i), NOW - 1000)
    server.refuse((r) => r.date === date(7) || r.date === date(220))
    const { sent } = await syncOnce(server.as('a'), phone.side)
    expect(sent).toBe(248)
    expect(server.rows('a', 'days')).toHaveLength(248)
    // Sending them again won't help: they leave the outbox, and stay on the phone.
    expect(phone.outbox.size).toBe(0)
    // Isolated by halving, not one request per row.
    expect(server.calls.upsert).toBeLessThan(40)
  })
  it('still receives after a refused row', async () => {
    const server = createFakeServer(NOW)
    await server.as('a').upsert('days', [{ date: '2026-12-01', gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) }])
    const phone = memoryPhone()
    phone.queueDay('2026-12-02', NOW - 1000)
    server.refuse(() => true)
    const { received } = await syncOnce(server.as('a'), phone.side)
    expect(received).toBe(1)
  })
  it('keeps each request under about a megabyte, whatever the row count', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    const big = 'x'.repeat(90_000)
    for (let i = 0; i < 30; i++) {
      const d = date(i)
      phone.outbox.set(`workout:${d}`, { table: 'workouts', key: `workout:${d}`, at: NOW - 1000, row: { date: d, items: [{ exerciseId: big, sets: [] }], updated_at: serverTime(NOW - 1000) } })
    }
    const sizes: number[] = []
    const client = server.as('a')
    const measuring = { ...client, upsert: (t: Table, r: readonly object[]) => (sizes.push(JSON.stringify(r).length), client.upsert(t, r)) }
    await syncOnce(measuring, phone.side)
    expect(server.rows('a', 'workouts')).toHaveLength(30)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1_000_000)
  })
  it('forgets a batch once the server answered, even if a later batch fails', async () => {
    const server = createFakeServer(NOW)
    const phone = memoryPhone()
    for (let i = 0; i < 250; i++) phone.queueDay(date(i), NOW - 1000)
    const client = server.as('a')
    let n = 0
    const second = { ...client, upsert: (t: Table, r: readonly object[]) => (++n === 2 ? Promise.reject(new TypeError('Failed to fetch')) : client.upsert(t, r)) }
    await expect(syncOnce(second, phone.side)).rejects.toThrow()
    expect(phone.outbox.size).toBe(50)
  })
})

describe('receiving', () => {
  it('reads more than 1,000 rows in full, a page at a time', async () => {
    const server = createFakeServer(NOW)
    const other = server.as('a')
    for (let i = 0; i < 2500; i += 200) {
      await other.upsert('days', Array.from({ length: Math.min(200, 2500 - i) }, (_, j) => ({ date: date(i + j), gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) })))
    }
    const phone = memoryPhone()
    await syncOnce(server.as('a'), phone.side)
    const days = phone.applied.filter((a) => a.table === 'days')
    expect(days.map((a) => a.rows.length)).toEqual([1000, 1000, 500])
    expect(new Set(days.flatMap((a) => a.rows.map((r) => r.date))).size).toBe(2500)
  })
  it('receives plates, then exercises, then days, then workouts', async () => {
    const server = createFakeServer(NOW)
    const a = server.as('a')
    await a.upsert('workouts', [{ date: '2026-12-29', items: [], updated_at: serverTime(NOW) }])
    await a.upsert('days', [{ date: '2026-12-29', gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) }])
    await a.upsert('exercises', [{ id: 'x1', data: { name: 'A' }, deleted: false, updated_at: serverTime(NOW) }])
    await a.upsert('plates', [{ types: [], updated_at: serverTime(NOW) }])
    const phone = memoryPhone()
    await syncOnce(a, phone.side)
    expect(phone.applied.map((x) => x.table)).toEqual(['plates', 'exercises', 'days', 'workouts'])
  })
  it('starts the next receive a minute before the last row it received', async () => {
    const server = createFakeServer(NOW)
    const a = server.as('a')
    await a.upsert('days', [{ date: '2026-12-28', gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) }])
    const phone = memoryPhone()
    await syncOnce(a, phone.side)
    server.now += 30_000
    await a.upsert('days', [{ date: '2026-12-29', gym: 'pull', boulder: false, source: 'manual', updated_at: serverTime(server.now) }])
    server.now += 120_000
    await a.upsert('days', [{ date: '2026-12-30', gym: 'legs', boulder: false, source: 'manual', updated_at: serverTime(server.now) }])
    phone.applied.length = 0
    await syncOnce(a, phone.side)
    // 28th and 29th are within a minute of the cursor; all three come again, harmlessly.
    expect(phone.applied.flatMap((x) => x.rows.map((r) => r.date))).toEqual(['2026-12-28', '2026-12-29', '2026-12-30'])
  })
  it('never moves the cursor backwards', async () => {
    const server = createFakeServer(NOW)
    const a = server.as('a')
    await a.upsert('days', [{ date: '2026-12-28', gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) }])
    const phone = memoryPhone()
    await syncOnce(a, phone.side)
    const first = phone.cursors.get('days')!
    phone.cursors.set('days', serverTime(NOW + 30_000))
    await syncOnce(a, phone.side)
    expect(micros(phone.cursors.get('days'))).toBe(micros(serverTime(NOW + 30_000)))
    expect(micros(first)).toBeLessThan(micros(serverTime(NOW + 30_000)))
  })
  it('keeps the cursor at the last page applied when the connection drops', async () => {
    const server = createFakeServer(NOW)
    const a = server.as('a')
    for (let i = 0; i < 1500; i += 200) {
      await a.upsert('days', Array.from({ length: Math.min(200, 1500 - i) }, (_, j) => ({ date: date(i + j), gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(NOW) })))
    }
    const phone = memoryPhone()
    const client = { ...a, pull: async (...args: Parameters<typeof a.pull>) => { if (args[2]) throw new TypeError('Failed to fetch'); return a.pull(...args) } }
    await expect(syncOnce(client, phone.side)).rejects.toThrow()
    expect(phone.applied.filter((x) => x.table === 'days')).toHaveLength(1)
    expect(phone.cursors.get('days')).toBe(phone.applied.find((x) => x.table === 'days')!.cursor)
  })
})
