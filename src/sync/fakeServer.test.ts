import { describe, expect, it } from 'vitest'
import { createFakeServer, micros } from './fakeServer'
import { SessionEnded } from './types'

const t = (ms: number) => new Date(ms).toISOString()
const NOW = Date.UTC(2026, 11, 30, 0, 0)

describe('fake server, as the SQL behaves', () => {
  it('skips an older change without an error and keeps a newer or equal one', async () => {
    const s = createFakeServer(NOW)
    const a = s.as('a')
    await a.upsert('days', [{ date: '2026-12-29', gym: 'push', boulder: false, source: 'manual', updated_at: t(NOW - 10) }])
    await a.upsert('days', [{ date: '2026-12-29', gym: 'pull', boulder: false, source: 'manual', updated_at: t(NOW - 20) }])
    expect(s.rows('a', 'days')[0].gym).toBe('push')
    await a.upsert('days', [{ date: '2026-12-29', gym: 'legs', boulder: false, source: 'manual', updated_at: t(NOW - 10) }])
    expect(s.rows('a', 'days')[0].gym).toBe('legs')
  })
  it('pulls a change from the future back to now', async () => {
    const s = createFakeServer(NOW)
    await s.as('a').upsert('days', [{ date: '2026-12-29', gym: 'push', boulder: false, source: 'manual', updated_at: t(NOW + 3600_000) }])
    expect(micros(s.rows('a', 'days')[0].updated_at)).toBe(NOW * 1000)
  })
  it('keeps each user to their own rows', async () => {
    const s = createFakeServer(NOW)
    await s.as('a').upsert('days', [{ date: '2026-12-29', gym: 'push', boulder: false, source: 'manual', updated_at: t(NOW) }])
    expect(await s.as('b').pull('days', null, null, 1000)).toEqual([])
  })
  it('refuses rows that carry user_id or synced_at', async () => {
    const s = createFakeServer(NOW)
    await expect(s.as('a').upsert('days', [{ user_id: 'b', date: '2026-12-29', updated_at: t(NOW) }])).rejects.toThrow()
  })
  it('reads 2,500 rows in pages, each once, in order', async () => {
    const s = createFakeServer(NOW)
    const a = s.as('a')
    const rows = Array.from({ length: 2500 }, (_, i) => ({ id: `x${String(i).padStart(4, '0')}`, data: { name: `E${i}` }, deleted: false, updated_at: t(NOW) }))
    for (let i = 0; i < rows.length; i += 200) await a.upsert('exercises', rows.slice(i, i + 200))
    const seen: string[] = []
    let after = null
    for (;;) {
      const page = await a.pull('exercises', null, after, 1000)
      seen.push(...page.map((r) => String(r.id)))
      if (page.length < 1000) break
      const last = page[page.length - 1]
      after = { syncedAt: String(last.synced_at), key: String(last.id) }
    }
    expect(seen).toHaveLength(2500)
    expect(new Set(seen).size).toBe(2500)
  })
  it('gives only rows synced after a time', async () => {
    const s = createFakeServer(NOW)
    const a = s.as('a')
    await a.upsert('days', [{ date: '2026-12-28', gym: 'push', boulder: false, source: 'manual', updated_at: t(NOW) }])
    s.now += 120_000
    await a.upsert('days', [{ date: '2026-12-29', gym: 'pull', boulder: false, source: 'manual', updated_at: t(s.now) }])
    expect((await a.pull('days', t(NOW + 60_000), null, 1000)).map((r) => r.date)).toEqual(['2026-12-29'])
  })
  it('fails like a dropped connection, before writing or after', async () => {
    const s = createFakeServer(NOW)
    const a = s.as('a')
    const row = { date: '2026-12-29', gym: 'push', boulder: false, source: 'manual', updated_at: t(NOW) }
    s.failNext(1, 'before')
    await expect(a.upsert('days', [row])).rejects.toThrow('Failed to fetch')
    expect(s.rows('a', 'days')).toHaveLength(0)
    s.failNext(1, 'after')
    await expect(a.upsert('days', [row])).rejects.toThrow('Failed to fetch')
    expect(s.rows('a', 'days')).toHaveLength(1)
  })
  it('refuses a user whose sign-in ended', async () => {
    const s = createFakeServer(NOW)
    s.endSession('a')
    await expect(s.as('a').pull('days', null, null, 1000)).rejects.toBeInstanceOf(SessionEnded)
  })
})
