import type { BrowserContext, Page, Route } from '@playwright/test'

// A stand-in for Supabase Auth and PostgREST at the made-up address the e2e builds use
// (playwright.config.ts), answered in the test process through page.route. One instance
// can serve several browsers, like the real project. Enough of each API for Rok: email
// codes (always 123456), sessions, the four tables with keyset pulls, and delete_account.

export const SUPABASE = 'https://rok-e2e.supabase.test'
export const CODE = '123456'

type Table = 'days' | 'workouts' | 'exercises' | 'plates'
const KEY: Record<Table, string> = { days: 'date', workouts: 'date', exercises: 'id', plates: 'user_id' }
type Row = Record<string, unknown> & { synced_at: string; updated_at?: string }

interface User {
  id: string
  email: string
  name?: string
}

export class FakeSupabase {
  users = new Map<string, User>()
  private rows = new Map<string, Map<string, Row>>()
  private tokens = new Map<string, string>()
  private ids = 0
  private tick = 0
  /** Every email a code was sent to. */
  codes: string[] = []
  /** Every request, as "METHOD /path". */
  calls: string[] = []
  /** Requests fail as if offline. */
  offline = false

  async attach(target: Page | BrowserContext) {
    await target.route(`${SUPABASE}/**`, (route) => this.handle(route))
  }

  /** Rows the account holds in a table, in no particular order. */
  table(email: string, table: Table): Row[] {
    const u = this.users.get(email)
    return u ? [...(this.rows.get(`${u.id}:${table}`)?.values() ?? [])] : []
  }

  /** An account that already exists, with rows written as another phone would have sent them. */
  seed(email: string, tables: Partial<Record<Table, Record<string, unknown>[]>>, name?: string) {
    const u = this.user(email)
    if (name) u.name = name
    for (const [t, rows] of Object.entries(tables) as [Table, Record<string, unknown>[]][]) this.upsert(u.id, t, rows)
    return u
  }

  private user(email: string): User {
    let u = this.users.get(email)
    if (!u) this.users.set(email, (u = { id: `00000000-0000-4000-8000-${String(++this.ids).padStart(12, '0')}`, email }))
    return u
  }

  private now(): string {
    // Microseconds, always later, like clock_timestamp().
    const us = ++this.tick
    const d = new Date(Date.UTC(2026, 11, 29, 0, 0, 0) + Math.floor(us / 1000))
    return d.toISOString().replace('Z', '') + String(us % 1000).padStart(3, '0') + '+00:00'
  }

  private upsert(userId: string, table: Table, rows: Record<string, unknown>[]) {
    const key = `${userId}:${table}`
    const held = this.rows.get(key) ?? new Map<string, Row>()
    this.rows.set(key, held)
    for (const r of rows) {
      const k = table === 'plates' ? userId : String(r[KEY[table]])
      const old = held.get(k)
      // The sync_guard trigger: an older change is skipped without an error.
      if (old && typeof old.updated_at === 'string' && typeof r.updated_at === 'string' && Date.parse(r.updated_at) < Date.parse(old.updated_at)) continue
      held.set(k, { ...old, ...r, user_id: userId, synced_at: this.now() })
    }
  }

  private session(u: User) {
    const access = `access-${u.id}-${++this.tick}`
    this.tokens.set(access, u.id)
    return {
      access_token: access,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: `refresh-${u.id}`,
      user: this.userJson(u),
    }
  }

  private userJson(u: User) {
    return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: u.name ? { name: u.name } : {}, app_metadata: {}, created_at: '2026-12-01T00:00:00Z' }
  }

  private who(route: Route): User | null {
    const token = (route.request().headers()['authorization'] ?? '').replace(/^Bearer /, '')
    const id = this.tokens.get(token)
    return [...this.users.values()].find((u) => u.id === id) ?? null
  }

  private async handle(route: Route) {
    const req = route.request()
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
      'access-control-expose-headers': '*',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const url = new URL(req.url())
    this.calls.push(`${req.method()} ${url.pathname}`)
    if (this.offline) return route.abort('internetdisconnected')
    const json = (status: number, body?: unknown) =>
      route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: body === undefined ? '' : JSON.stringify(body) })
    const body = () => {
      try {
        return JSON.parse(req.postData() ?? 'null')
      } catch {
        return null
      }
    }
    const path = url.pathname

    if (path === '/auth/v1/otp') {
      this.codes.push(String(body()?.email ?? ''))
      return json(200, {})
    }
    if (path === '/auth/v1/verify') {
      const b = body()
      if (b?.token !== CODE) return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
      return json(200, this.session(this.user(String(b.email))))
    }
    if (path === '/auth/v1/token') {
      const refresh = String(body()?.refresh_token ?? '')
      const u = [...this.users.values()].find((x) => `refresh-${x.id}` === refresh)
      return u ? json(200, this.session(u)) : json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors })

    const u = this.who(route)
    if (path === '/auth/v1/user') {
      if (!u) return json(403, { code: 403, error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist' })
      if (req.method() === 'PUT') {
        const name = body()?.data?.name
        u.name = typeof name === 'string' && name ? name : undefined
      }
      return json(200, this.userJson(u))
    }
    if (!u) return json(401, { code: 'PGRST301', message: 'JWT expired' })

    if (path === '/rest/v1/rpc/delete_account') {
      this.users.delete(u.email)
      for (const k of [...this.rows.keys()]) if (k.startsWith(`${u.id}:`)) this.rows.delete(k)
      return route.fulfill({ status: 204, headers: cors })
    }
    const table = path.replace('/rest/v1/', '') as Table
    if (!(table in KEY)) return json(404, { message: 'Not found' })
    if (req.method() === 'POST') {
      const rows = body()
      this.upsert(u.id, table, Array.isArray(rows) ? rows : [rows])
      return route.fulfill({ status: 201, headers: cors })
    }
    // GET: synced_at after `since`, then after (synced_at, key), in order.
    const q = url.searchParams
    const since = q.get('synced_at')?.replace(/^gt\./, '') ?? null
    const after = q.get('or')?.match(/^\(synced_at\.gt\."([^"]+)",and\(synced_at\.eq\."[^"]+",\w+\.gt\."((?:[^"\\]|\\.)*)"\)\)$/)
    const key = KEY[table]
    const micros = (s: string) => {
      const m = s.match(/^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$/)!
      return Date.parse(m[1] + m[3].replace(/^$/, 'Z')) * 1000 + Number((m[2] ?? '').padEnd(6, '0').slice(0, 6))
    }
    let out = this.table(u.email, table)
    if (since) out = out.filter((r) => micros(r.synced_at) > micros(since))
    if (after) {
      const at = micros(after[1])
      const k = after[2].replace(/\\(.)/g, '$1')
      out = out.filter((r) => micros(r.synced_at) > at || (micros(r.synced_at) === at && String(r[key]) > k))
    }
    out.sort((a, b) => micros(a.synced_at) - micros(b.synced_at) || String(a[key]).localeCompare(String(b[key])))
    return json(200, out.slice(0, Number(q.get('limit') ?? 1000)))
  }
}
