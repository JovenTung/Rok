import { GoTrueClient, isAuthApiError, isAuthRetryableFetchError, isAuthSessionMissingError, type Session, type User } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { MAX_PERSON_NAME } from '../storage/migrate'
import { AccountGone, BadRows, KEY_COLUMN, Offline, SessionEnded, type AccountUser, type Online, type SyncServer, type Table } from './types'

// The account and the online copy, through @supabase/auth-js and @supabase/postgrest-js
// (PRD-next Part 6, "Code"). Only this file imports them, and it loads only when someone
// signs in or is signed in, so the first load doesn't change.
//
// Sign-in is a 6-digit code by email, never a link: a link would open Safari, which
// doesn't share storage with the installed app. The session is kept in localStorage
// under 'rok.auth'. Every request asks for the session first, so an expired access token
// is refreshed before it's used. The libraries' own retries are off: the scheduler waits
// 5 seconds, then 30, then 5 minutes.

export const AUTH_KEY = 'rok.auth'

/** Signed out for good, as opposed to offline: auth-js removes its key only then. */
export const sessionGone = (storage: Pick<Storage, 'getItem'>) => storage.getItem(AUTH_KEY) === null

const COLUMNS: Record<Table, string> = {
  days: 'date,gym,boulder,source,updated_at,synced_at',
  workouts: 'date,items,updated_at,synced_at',
  exercises: 'id,data,deleted,updated_at,synced_at',
  plates: 'user_id,types,updated_at,synced_at',
}

/** The whole primary key. user_id isn't sent: the database fills it in from the sign-in. */
export const ON_CONFLICT: Record<Table, string> = { days: 'user_id,date', workouts: 'user_id,date', exercises: 'user_id,id', plates: 'user_id' }

/** A value inside or=(...): quoted, so commas, brackets and dots in it can't break the filter. */
const quote = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

function accountUser(u: User): AccountUser {
  const raw = u.user_metadata?.name
  const name = typeof raw === 'string' ? raw.trim().slice(0, MAX_PERSON_NAME) || undefined : undefined
  return { id: u.id, email: u.email ?? '', name }
}

interface Answer {
  error: { message: string; code?: string } | null
  status: number
}

/** Sorts a failed answer: try later, refused rows, or a sign-in problem to look into. */
function failure({ error, status }: Answer): Error | 'auth' | 'gone?' {
  const code = error?.code ?? ''
  if (status === 401 || status === 403) return 'auth'
  // The rows point at a user who no longer exists: the account was deleted.
  if (code === '23503') return 'gone?'
  if (status === 413 || ((status === 400 || status === 409 || status === 422) && /^(2[23]|PGRST10[02])/.test(code))) return new BadRows(`${status} ${code} ${error?.message ?? ''}`)
  return new Offline(`${status} ${code} ${error?.message ?? ''}`)
}

export interface OnlineOptions {
  url: string
  key: string
  storage?: Storage
  fetch?: typeof fetch
  /** How long one request may take, in ms. */
  timeout?: number
}

export function createOnline({ url, key, storage = localStorage, fetch: fetchFn = (...a) => fetch(...a), timeout = 20_000 }: OnlineOptions): Online {
  const base = url.replace(/\/+$/, '')
  const auth = new GoTrueClient({
    url: `${base}/auth/v1`,
    headers: { apikey: key },
    storageKey: AUTH_KEY,
    storage,
    detectSessionInUrl: false,
    persistSession: true,
    // No timer and no request at start: getSession refreshes the token when it's needed.
    autoRefreshToken: false,
    fetch: fetchFn,
  })
  const rest = new PostgrestClient(`${base}/rest/v1`, { headers: { apikey: key }, fetch: fetchFn, retry: false, timeout })

  /** The last session seen, for the send when the app is hidden (it can't wait for a refresh). */
  let latest: Session | null = null
  /** A sign-out still finishing: a new sign-in waits for it, so it can't remove the new session. */
  let leaving: Promise<void> | null = null

  async function token(): Promise<string> {
    let answer
    try {
      answer = await auth.getSession()
    } catch (err) {
      throw new Offline(String(err))
    }
    const { data, error } = answer
    if (data.session) {
      latest = data.session
      return data.session.access_token
    }
    latest = null
    if (error && isAuthRetryableFetchError(error)) throw new Offline(error.message)
    if (sessionGone(storage)) throw new SessionEnded()
    throw new Offline(error?.message ?? 'No session')
  }

  async function user(): Promise<AccountUser> {
    const t = await token()
    let { data, error } = await auth.getUser(t)
    if (!data.user && isAuthApiError(error) && error.status === 401 && error.code !== 'user_not_found') {
      // The token wasn't accepted: refresh it once.
      await auth.refreshSession().catch(() => {})
      ;({ data, error } = await auth.getUser(await token()))
    }
    if (data.user) return accountUser(data.user)
    if (isAuthRetryableFetchError(error)) throw new Offline(error.message)
    if (isAuthApiError(error) && (error.code === 'user_not_found' || error.status === 404)) throw new AccountGone()
    if (isAuthSessionMissingError(error) || (isAuthApiError(error) && (error.status === 401 || error.status === 403))) throw new SessionEnded()
    throw new Offline(error?.message ?? 'No user')
  }

  /** Runs a request with the session's token; refreshes once if the token was refused. */
  async function authorised(run: (token: string) => PromiseLike<Answer>): Promise<void> {
    let answer = await run(await token())
    if (answer.error && failure(answer) === 'auth') {
      await auth.refreshSession().catch(() => {})
      answer = await run(await token())
    }
    if (!answer.error) return
    const why = failure(answer)
    if (why instanceof Error) throw why
    // Still refused, or the rows' user is missing: the account decides which it is.
    await user()
    throw why === 'gone?' ? new BadRows('Foreign key') : new Offline(`Refused: ${answer.status}`)
  }

  const server: SyncServer = {
    async upsert(table, rows) {
      await authorised((t) =>
        rest
          .from(table)
          .upsert(rows as object[], { onConflict: ON_CONFLICT[table], defaultToNull: false })
          .setHeader('Authorization', `Bearer ${t}`),
      )
    },
    async pull(table, since, after, limit) {
      const keyCol = KEY_COLUMN[table]
      let rows: Record<string, unknown>[] = []
      await authorised(async (t) => {
        let q = rest.from(table).select(COLUMNS[table])
        if (since) q = q.gt('synced_at', since)
        if (after) q = q.or(`synced_at.gt.${quote(after.syncedAt)},and(synced_at.eq.${quote(after.syncedAt)},${keyCol}.gt.${quote(after.key)})`)
        const answer = await q
          .order('synced_at', { ascending: true })
          .order(keyCol, { ascending: true })
          .limit(limit)
          .setHeader('Authorization', `Bearer ${t}`)
        rows = (answer.data as Record<string, unknown>[] | null) ?? []
        // A refused pull isn't about the rows, so it's never BadRows.
        return answer.error && answer.status >= 400 && answer.status < 500 && answer.status !== 401 && answer.status !== 403 ? { error: answer.error, status: 503 } : answer
      })
      return rows
    },
  }

  return {
    server,
    async sendCode(email) {
      await leaving
      const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
      if (!error) return 'sent'
      if (isAuthRetryableFetchError(error)) return 'offline'
      if (isAuthApiError(error) && error.status === 429) return 'too-many'
      return 'refused'
    },
    async verifyCode(email, code) {
      await leaving
      const { data, error } = await auth.verifyOtp({ email, token: code, type: 'email' })
      if (data.user && data.session) {
        latest = data.session
        return accountUser(data.user)
      }
      return error && isAuthRetryableFetchError(error) ? 'offline' : 'wrong'
    },
    user,
    async saveName(name) {
      await token()
      const { error } = await auth.updateUser({ data: { name } })
      if (!error) return
      if (isAuthSessionMissingError(error)) throw new SessionEnded()
      throw new Offline(error.message)
    },
    signOut() {
      latest = null
      // The phone's session goes even when the server can't be told (offline): ignore the error.
      return (leaving ??= auth
        .signOut({ scope: 'local' })
        .then(
          () => {},
          () => {},
        )
        .finally(() => {
          leaving = null
        }))
    },
    async deleteAccount() {
      await authorised((t) => rest.rpc('delete_account').setHeader('Authorization', `Bearer ${t}`))
    },
    sendHidden(owner, table, rows) {
      const s = latest
      // Another account's sign-in would make them its rows. Too close to expiring to be
      // accepted: the next sync sends them instead.
      if (!s || s.user?.id !== owner || !rows.length || (s.expires_at ?? 0) * 1000 - Date.now() < 90_000) return false
      try {
        void fetchFn(`${base}/rest/v1/${table}?on_conflict=${ON_CONFLICT[table]}`, {
          method: 'POST',
          keepalive: true,
          headers: {
            apikey: key,
            Authorization: `Bearer ${s.access_token}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,missing=default,return=minimal',
          },
          body: JSON.stringify(rows),
        }).catch(() => {})
        return true
      } catch {
        return false
      }
    },
  }
}
