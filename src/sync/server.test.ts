import { describe, expect, it } from 'vitest'
import { AUTH_KEY, createOnline } from './server'
import { AccountGone, BadRows, Offline, SessionEnded } from './types'

// server.ts with the real auth-js and postgrest-js, talking to a fake fetch: what each
// request looks like, and how each kind of answer is sorted.

const URL_ = 'https://rok-test.supabase.co'
const KEY = 'sb_publishable_test'

class MemoryStorage implements Storage {
  private m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  clear() {
    this.m.clear()
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v))
  }
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (sub: string, exp: number) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, exp, role: 'authenticated', aud: 'authenticated' })}.sig`

const USER = { id: 'user-a', email: 'a@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: { name: '  Joven  ' }, app_metadata: {}, created_at: '2026-12-01T00:00:00Z' }

function session(token = 'one', expiresIn = 3600) {
  const exp = Math.floor(Date.now() / 1000) + expiresIn
  return { access_token: jwt(`user-a-${token}`, exp), token_type: 'bearer', expires_in: expiresIn, expires_at: exp, refresh_token: `refresh-${token}`, user: USER }
}

interface Seen {
  method: string
  url: URL
  headers: Record<string, string>
  body: unknown
  keepalive?: boolean
}

type Reply = { status: number; body?: unknown } | 'network'

/** A fake Supabase: each route answers from a queue, or with a default. */
function fakeSupabase() {
  const seen: Seen[] = []
  const queued = new Map<string, Reply[]>()
  const defaults: Record<string, Reply> = {
    'POST /auth/v1/otp': { status: 200, body: {} },
    'POST /auth/v1/verify': { status: 200, body: session() },
    'GET /auth/v1/user': { status: 200, body: USER },
    'POST /auth/v1/token': { status: 200, body: session('two') },
    'POST /auth/v1/logout': { status: 204 },
    'PUT /auth/v1/user': { status: 200, body: { ...USER, user_metadata: { name: 'New' } } },
  }
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const h = new Headers(init?.headers)
    const headers: Record<string, string> = {}
    h.forEach((v, k) => (headers[k] = v))
    const raw = init?.body ? String(init.body) : undefined
    seen.push({ method: init?.method ?? 'GET', url, headers, body: raw ? JSON.parse(raw) : undefined, keepalive: init?.keepalive })
    const route = `${init?.method ?? 'GET'} ${url.pathname}`
    const reply = queued.get(route)?.shift() ?? defaults[route] ?? { status: 200, body: [] }
    if (reply === 'network') throw new TypeError('Load failed')
    const body = reply.body === undefined ? null : JSON.stringify(reply.body)
    return new Response(body, { status: reply.status, headers: { 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' } })
  }) as typeof fetch
  return {
    seen,
    fetchFn,
    /** The next answers for one route, in order. */
    reply: (route: string, ...replies: Reply[]) => queued.set(route, [...(queued.get(route) ?? []), ...replies]),
    last: (path: string) => [...seen].reverse().find((s) => s.url.pathname === path),
  }
}

async function signedIn() {
  const sb = fakeSupabase()
  const storage = new MemoryStorage()
  const online = createOnline({ url: URL_ + '/', key: KEY, storage, fetch: sb.fetchFn })
  const who = await online.verifyCode('a@example.com', '123456')
  if (typeof who === 'string') throw new Error(who)
  return { sb, storage, online, who }
}

describe('signing in with a code', () => {
  it('asks for a code by email, creating the account if needed, with no link', async () => {
    const sb = fakeSupabase()
    const online = createOnline({ url: URL_, key: KEY, storage: new MemoryStorage(), fetch: sb.fetchFn })
    expect(await online.sendCode('a@example.com')).toBe('sent')
    const req = sb.last('/auth/v1/otp')!
    expect(req.url.origin).toBe(URL_)
    expect(req.headers.apikey).toBe(KEY)
    expect(req.body).toMatchObject({ email: 'a@example.com', create_user: true })
    expect(JSON.stringify(req.body)).not.toContain('redirect')
  })

  it('says why a code could not be sent', async () => {
    const sb = fakeSupabase()
    const online = createOnline({ url: URL_, key: KEY, storage: new MemoryStorage(), fetch: sb.fetchFn })
    sb.reply('POST /auth/v1/otp', 'network', { status: 429, body: { code: 'over_email_send_rate_limit', message: 'Too many' } }, { status: 400, body: { code: 'email_address_invalid', message: 'Bad' } })
    expect(await online.sendCode('a@example.com')).toBe('offline')
    expect(await online.sendCode('a@example.com')).toBe('too-many')
    expect(await online.sendCode('a@example.com')).toBe('refused')
  })

  it('checks the code, keeps the session under rok.auth and returns the account', async () => {
    const { sb, storage, who } = await signedIn()
    expect(sb.last('/auth/v1/verify')!.body).toMatchObject({ email: 'a@example.com', token: '123456', type: 'email' })
    expect(who).toEqual({ id: 'user-a', email: 'a@example.com', name: 'Joven' })
    expect(storage.getItem(AUTH_KEY)).toContain('refresh-one')
  })

  it('a wrong or old code, and no connection, are told apart', async () => {
    const sb = fakeSupabase()
    const online = createOnline({ url: URL_, key: KEY, storage: new MemoryStorage(), fetch: sb.fetchFn })
    sb.reply('POST /auth/v1/verify', { status: 403, body: { code: 'otp_expired', message: 'Token has expired or is invalid' } }, 'network')
    expect(await online.verifyCode('a@example.com', '000000')).toBe('wrong')
    expect(await online.verifyCode('a@example.com', '000000')).toBe('offline')
  })
})

describe('the online copy', () => {
  it('upserts on the whole primary key, with the token, and no nulls for missing keys', async () => {
    const { sb, online } = await signedIn()
    await online.server.upsert('days', [{ date: '2026-12-30', gym: 'push', boulder: false, source: 'manual', updated_at: '2026-12-30T01:00:00.000Z' }])
    const req = sb.last('/rest/v1/days')!
    expect(req.method).toBe('POST')
    expect(req.url.searchParams.get('on_conflict')).toBe('user_id,date')
    expect(req.headers.authorization).toMatch(/^Bearer ey/)
    expect(req.headers.apikey).toBe(KEY)
    expect(req.headers.prefer).toContain('resolution=merge-duplicates')
    expect(req.headers.prefer).toContain('missing=default')
    expect(req.body).toEqual([{ date: '2026-12-30', gym: 'push', boulder: false, source: 'manual', updated_at: '2026-12-30T01:00:00.000Z' }])

    await online.server.upsert('exercises', [{ id: 'x', data: {}, deleted: false, updated_at: 'u' }])
    expect(sb.last('/rest/v1/exercises')!.url.searchParams.get('on_conflict')).toBe('user_id,id')
    await online.server.upsert('plates', [{ types: [], updated_at: 'u' }])
    expect(sb.last('/rest/v1/plates')!.url.searchParams.get('on_conflict')).toBe('user_id')
  })

  it('pulls a page after a key, in order, with quoted values', async () => {
    const { sb, online } = await signedIn()
    sb.reply('GET /rest/v1/exercises', { status: 200, body: [{ id: 'b', synced_at: '2026-12-30T10:00:00.5+00:00' }] })
    const rows = await online.server.pull('exercises', '2026-12-30T09:59:00.000Z', { syncedAt: '2026-12-30T10:00:00.123456+00:00', key: 'a,"b)' }, 1000)
    expect(rows).toEqual([{ id: 'b', synced_at: '2026-12-30T10:00:00.5+00:00' }])
    const q = sb.last('/rest/v1/exercises')!.url.searchParams
    expect(q.get('select')).toBe('id,data,deleted,updated_at,synced_at')
    expect(q.get('synced_at')).toBe('gt.2026-12-30T09:59:00.000Z')
    expect(q.get('or')).toBe('(synced_at.gt."2026-12-30T10:00:00.123456+00:00",and(synced_at.eq."2026-12-30T10:00:00.123456+00:00",id.gt."a,\\"b)"))')
    expect(q.get('order')).toBe('synced_at.asc,id.asc')
    expect(q.get('limit')).toBe('1000')
  })

  it('no connection, a server error and a busy server mean try again later', async () => {
    const { sb, online } = await signedIn()
    sb.reply('POST /rest/v1/days', 'network', { status: 500, body: { message: 'boom' } }, { status: 429, body: { message: 'slow down' } })
    for (let i = 0; i < 3; i++) await expect(online.server.upsert('days', [{ date: '2026-12-30' }])).rejects.toBeInstanceOf(Offline)
    sb.reply('GET /rest/v1/days', 'network', { status: 400, body: { code: 'PGRST100', message: 'bad filter' } })
    for (let i = 0; i < 2; i++) await expect(online.server.pull('days', null, null, 1000)).rejects.toBeInstanceOf(Offline)
  })

  it('rows the database refuses are BadRows, so the rest can still be sent', async () => {
    const { sb, online } = await signedIn()
    sb.reply('POST /rest/v1/days', { status: 400, body: { code: '23514', message: 'check' } }, { status: 400, body: { code: '22008', message: 'date' } }, { status: 413, body: { message: 'too big' } })
    for (let i = 0; i < 3; i++) await expect(online.server.upsert('days', [{ date: '2026-02-30' }])).rejects.toBeInstanceOf(BadRows)
  })

  it('a refused token is refreshed once, then the request goes again', async () => {
    const { sb, online } = await signedIn()
    sb.reply('POST /rest/v1/days', { status: 401, body: { code: 'PGRST303', message: 'JWT expired' } }, { status: 201 })
    await online.server.upsert('days', [{ date: '2026-12-30' }])
    const sends = sb.seen.filter((s) => s.url.pathname === '/rest/v1/days')
    expect(sends).toHaveLength(2)
    expect(sends[1].headers.authorization).not.toBe(sends[0].headers.authorization)
    expect(sb.seen.some((s) => s.url.pathname === '/auth/v1/token')).toBe(true)
  })

  it('rows pointing at a deleted user mean the account is gone', async () => {
    const { sb, online } = await signedIn()
    sb.reply('POST /rest/v1/days', { status: 409, body: { code: '23503', message: 'foreign key' } })
    sb.reply('GET /auth/v1/user', { status: 403, body: { code: 'user_not_found', message: 'User from sub claim in JWT does not exist' } })
    await expect(online.server.upsert('days', [{ date: '2026-12-30' }])).rejects.toBeInstanceOf(AccountGone)
  })
})

describe('the account', () => {
  it('asks the server who is signed in, with the name checked', async () => {
    const { sb, online } = await signedIn()
    sb.reply('GET /auth/v1/user', { status: 200, body: { ...USER, user_metadata: { name: 42 } } })
    expect(await online.user()).toEqual({ id: 'user-a', email: 'a@example.com', name: undefined })
  })

  it('a deleted account, a revoked session and no connection are told apart', async () => {
    const { sb, online, storage } = await signedIn()
    sb.reply('GET /auth/v1/user', 'network', { status: 403, body: { code: 'user_not_found', message: 'gone' } }, { status: 403, body: { code: 'session_not_found', message: 'revoked' } })
    await expect(online.user()).rejects.toBeInstanceOf(Offline)
    await expect(online.user()).rejects.toBeInstanceOf(AccountGone)
    await expect(online.user()).rejects.toBeInstanceOf(SessionEnded)
    // auth-js drops a revoked session itself.
    expect(storage.getItem(AUTH_KEY)).toBeNull()
  })

  it('with no session saved, the sign-in has ended', async () => {
    const sb = fakeSupabase()
    const online = createOnline({ url: URL_, key: KEY, storage: new MemoryStorage(), fetch: sb.fetchFn })
    await expect(online.user()).rejects.toBeInstanceOf(SessionEnded)
    await expect(online.server.pull('days', null, null, 1000)).rejects.toBeInstanceOf(SessionEnded)
  })

  it('offline with an expired token is offline, not signed out', async () => {
    const sb = fakeSupabase()
    const storage = new MemoryStorage()
    const online = createOnline({ url: URL_, key: KEY, storage, fetch: sb.fetchFn })
    sb.reply('POST /auth/v1/verify', { status: 200, body: session('old', 10) })
    await online.verifyCode('a@example.com', '123456')
    for (let i = 0; i < 40; i++) sb.reply('POST /auth/v1/token', 'network')
    await expect(online.server.pull('days', null, null, 1000)).rejects.toBeInstanceOf(Offline)
    expect(storage.getItem(AUTH_KEY)).not.toBeNull()
  }, 40_000)

  it('saves the name with the account', async () => {
    const { sb, online } = await signedIn()
    await online.saveName('Jo')
    const req = sb.last('/auth/v1/user')!
    expect(req.method).toBe('PUT')
    expect(req.body).toMatchObject({ data: { name: 'Jo' } })
  })

  it('signs out on this phone even when the server cannot be told', async () => {
    const { sb, online, storage } = await signedIn()
    sb.reply('POST /auth/v1/logout', 'network')
    await online.signOut()
    expect(storage.getItem(AUTH_KEY)).toBeNull()
    expect(sb.last('/auth/v1/logout')!.url.searchParams.get('scope')).toBe('local')
  })

  it('deletes the account with the database function, and says when it could not', async () => {
    const { sb, online } = await signedIn()
    sb.reply('POST /rest/v1/rpc/delete_account', 'network', { status: 204 })
    await expect(online.deleteAccount()).rejects.toBeInstanceOf(Offline)
    await online.deleteAccount()
    expect(sb.last('/rest/v1/rpc/delete_account')!.headers.authorization).toMatch(/^Bearer /)
  })

  it('sends rows with keepalive when the app is hidden, only with a fresh token', async () => {
    const { sb, online } = await signedIn()
    await online.user()
    expect(online.sendHidden('user-a', 'days', [{ date: '2026-12-30' }])).toBe(true)
    const req = sb.last('/rest/v1/days')!
    expect(req.keepalive).toBe(true)
    expect(req.url.searchParams.get('on_conflict')).toBe('user_id,date')
    expect(req.headers.prefer).toContain('resolution=merge-duplicates')
    expect(online.sendHidden('user-a', 'days', [])).toBe(false)
  })

  it('sends rows as the app hides only with the sign-in of the account they belong to', async () => {
    const { sb, online } = await signedIn()
    const before = sb.seen.length
    expect(online.sendHidden('user-b', 'days', [{ date: '2026-12-30' }])).toBe(false)
    expect(sb.seen).toHaveLength(before)
  })
})
