import type { Repository } from '../storage/repository'
import type { DaySync } from '../storage/types'

// What the screens know about online backup, without loading it (PRD-next Part 6, "Code":
// no screen imports Supabase). Where this phone stands comes from what's saved; what a sync
// is doing right now comes from the controller, once it's loaded, through `live`.

const env = import.meta.env
export const SYNC_URL: string = env.VITE_SUPABASE_URL ?? ''
export const SYNC_KEY: string = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
/** Built with the project's address and key. Without them the sheet keeps only export and import. */
export const canSync = !!(SYNC_URL && SYNC_KEY)

/** Where auth-js keeps the session. */
export const AUTH_KEY = 'rok.auth'

export function hasSession(): boolean {
  try {
    return localStorage.getItem(AUTH_KEY) !== null
  } catch {
    return false
  }
}

/** unavailable: not built with Supabase · off: not signed in · on: backing up · ended: signed in, but the sign-in has ended */
export type Backup = 'unavailable' | 'off' | 'on' | 'ended'

export function backupOf(sync: DaySync | undefined, session: boolean, ended = false): Backup {
  if (!canSync) return 'unavailable'
  if (!sync?.signedIn) return 'off'
  return session && sync.owner && !ended ? 'on' : 'ended'
}

export interface Live {
  /** The last sync failed (offline, or the server couldn't answer). */
  failed: boolean
  /** Changes waiting to be backed up, counted after the last sync. */
  waiting: number
  /** The sign-in ended during this visit. */
  ended: boolean
}

let live: Live = { failed: false, waiting: 0, ended: false }
const listeners = new Set<() => void>()

export const liveSync = {
  get: (): Live => live,
  subscribe(fn: () => void): () => void {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  set(patch: Partial<Live>) {
    const next = { ...live, ...patch }
    if (next.failed === live.failed && next.waiting === live.waiting && next.ended === live.ended) return
    live = next
    listeners.forEach((fn) => fn())
  },
}

const MIN = 60_000
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`

/** "Just now", "5 minutes ago", "2 hours ago", "3 days ago". */
export function agoText(at: number, now: number): string {
  const d = now - at
  if (d < MIN) return 'Just now'
  if (d < 60 * MIN) return plural(Math.floor(d / MIN), 'minute')
  if (d < 24 * 60 * MIN) return plural(Math.floor(d / (60 * MIN)), 'hour')
  return plural(Math.floor(d / (24 * 60 * MIN)), 'day')
}

export const backedUpText = (at: number | undefined, now: number) => (at === undefined ? 'Not backed up yet' : `Backed up ${agoText(at, now).toLowerCase()}`)

export const waitingText = (n: number) => `${n} change${n === 1 ? '' : 's'} waiting for a connection`

/** The sync code: the controller, auth-js and postgrest-js, in one chunk. */
export const loadSync = () => import('./controller')

/**
 * After the first paint, starts backing up if this phone is signed in, or holds a session
 * (an account step that never finished, to be tidied up). Nobody else loads the libraries.
 */
export function startSyncAfterPaint(repo: Repository) {
  if (!canSync || (!repo.getDays().sync?.signedIn && !hasSession())) return
  requestAnimationFrame(() =>
    setTimeout(() => {
      loadSync()
        .then((m) => m.start())
        .catch((err) => console.warn('Rok: could not start online backup', err))
    }, 0),
  )
}
