import { exportNow } from '../storage/exportFile'
import { repository, type Repository } from '../storage/repository'
import { createAccount, type Deleted, type SignIn } from './account'
import { localSide } from './local'
import { createScheduler } from './schedule'
import { createOnline } from './server'
import { hasSession, liveSync, SYNC_KEY, SYNC_URL } from './status'
import { Offline, SessionEnded, type CodeSent, type Online, type Table } from './types'

// Runs online backup on this phone (PRD-next Part 6, "When"). Loaded after the first paint
// on a phone that's signed in, or when the backup sheet signs in; nothing on the way to
// the calendar imports it.
//
// Syncs straight away on opening, on coming back to the app and on signing in; 3 seconds
// after the last change; and when the connection comes back. As the app goes to the
// background, whatever is waiting is sent with keepalive, so it gets there even if the
// phone stops the app; it stays waiting until a proper sync confirms it.

export interface ControllerDeps {
  online: Online
  repo: Repository
  exportText: () => Promise<string>
  isOnline: () => boolean
  doc: EventTarget & { visibilityState: DocumentVisibilityState }
  win: EventTarget
  hasSession: () => boolean
}

export interface Controller {
  /** Starts listening for changes, and syncs if signed in. Safe to call again. */
  start(): void
  sendCode(email: string): Promise<CodeSent>
  verifyCode(email: string, code: string): Promise<SignIn>
  replaceWithAccount(): Promise<'done' | 'failed'>
  keepMine(): Promise<void>
  /** Sends what's waiting (for up to `limit` ms, and not offline), then says how much still is. */
  beforeSignOut(limit?: number): Promise<number>
  signOut(): Promise<void>
  deleteAccount(alsoFromPhone: boolean): Promise<Deleted>
  waiting(): Promise<number>
}

/** Browsers send at most 64 KB with keepalive. */
export const KEEPALIVE_CHARS = 60_000
/** Most important first: a day is small, and the one most likely to have just changed. */
const HIDDEN_ORDER: readonly Table[] = ['days', 'plates', 'workouts', 'exercises']

export function createController(d: ControllerDeps): Controller {
  const account = createAccount({ online: d.online, repo: d.repo, exportText: d.exportText })
  const linked = () => {
    const s = d.repo.getDays().sync
    return !!s?.signedIn && !!s.owner
  }

  async function countWaiting() {
    try {
      liveSync.set({ waiting: await account.waiting() })
    } catch {
      // The count is only shown; the next one will do.
    }
  }

  /** A sign-in step is under way: a session without a linked phone is expected. */
  let stepping = false
  /** Another account signed in and its question is open: its session is on this phone until the answer. */
  let asking = false
  /** While either, the session may be another account's: nothing syncs and nothing is sent. */
  const busy = () => stepping || asking

  const scheduler = createScheduler({
    async run() {
      // A sync now would sign that account out from under the question (it isn't the owner).
      // Stops like an ended sign-in: signing in resumes it.
      if (busy()) throw new SessionEnded('Signing in')
      if (!d.isOnline()) throw new Offline('No connection')
      await account.sync()
    },
    onState(state) {
      if (state === 'syncing') return
      if (state === 'done') liveSync.set({ failed: false })
      else if (state === 'failed') liveSync.set({ failed: true })
      else liveSync.set({ ended: true })
      void countWaiting()
    },
  })

  /** Days, plates and the name wait in DaySync: a sync is due when an entry is added or restamped, not when one settles. */
  let outbox = d.repo.getDays().sync?.outbox ?? {}
  function daysChanged() {
    const next = d.repo.getDays().sync?.outbox ?? {}
    if (next === outbox) return
    const added = Object.entries(next).some(([key, at]) => outbox[key] !== at)
    outbox = next
    if (added && linked()) changed()
  }
  function changed() {
    if (!linked()) return
    scheduler.changed()
    void countWaiting()
  }

  async function sendHidden() {
    const owner = d.repo.getDays().sync?.owner
    if (busy() || !linked() || !owner || !d.isOnline() || !d.hasSession()) return
    const store = await d.repo.workouts()
    const pending = await localSide(d.repo, store).pending()
    let room = KEEPALIVE_CHARS
    for (const table of HIDDEN_ORDER) {
      const rows: Record<string, unknown>[] = []
      for (const p of pending) {
        if (p.table !== table || !p.row) continue
        const size = JSON.stringify(p.row).length + 1
        if (size > room) continue
        room -= size
        rows.push(p.row as unknown as Record<string, unknown>)
      }
      if (rows.length && !d.online.sendHidden(owner, table, rows)) return
    }
  }

  let listening = false
  function listen() {
    if (listening) return
    listening = true
    d.repo.subscribe(daysChanged)
    void d.repo.workouts().then((store) => store.onNote(changed))
    d.doc.addEventListener('visibilitychange', () => {
      if (d.doc.visibilityState === 'hidden') void sendHidden().catch(() => {})
      else if (linked()) scheduler.request(0)
    })
    d.win.addEventListener('online', () => {
      if (linked()) scheduler.online()
    })
  }

  /** Signed in and linked: from now on, back up. */
  function backingUp() {
    listen()
    outbox = d.repo.getDays().sync?.outbox ?? {}
    liveSync.set({ ended: false, failed: false })
    scheduler.resume()
  }

  const step = async <T>(run: () => Promise<T>): Promise<T> => {
    stepping = true
    try {
      return await run()
    } finally {
      stepping = false
    }
  }

  return {
    start() {
      const first = !listening
      listen()
      if (linked()) {
        if (d.hasSession()) scheduler.request(0)
        else liveSync.set({ ended: true })
      } else if (first && !stepping && d.hasSession()) {
        // An account step that never finished (the app was closed during it): tidy it away.
        void d.online.signOut()
      }
      void countWaiting()
    },

    sendCode: (email) => step(() => account.sendCode(email)),

    verifyCode: (email, code) =>
      step(async () => {
        asking = false
        const result = await account.verifyCode(email, code)
        asking = result === 'other-account'
        if (result === 'done') backingUp()
        return result
      }),

    replaceWithAccount: () =>
      step(async () => {
        asking = false
        const result = await account.replaceWithAccount()
        if (result === 'done') backingUp()
        return result
      }),

    async keepMine() {
      await account.keepMine()
      asking = false
    },

    async beforeSignOut(limit = 10_000) {
      if (linked() && d.isOnline() && d.hasSession()) {
        let timer: ReturnType<typeof setTimeout> | undefined
        await Promise.race([scheduler.syncNow(), new Promise((r) => (timer = setTimeout(r, limit)))])
        clearTimeout(timer)
      }
      return account.waiting()
    },

    async signOut() {
      await account.signOut()
      liveSync.set({ failed: false })
    },

    async deleteAccount(alsoFromPhone) {
      const result = await account.deleteAccount(alsoFromPhone)
      if (result === 'done') liveSync.set({ failed: false, waiting: 0, ended: false })
      return result
    },

    waiting: () => account.waiting(),
  }
}

let shared: Controller | null = null

/** The phone's controller, over Supabase and the app's repository. */
export function controller(): Controller {
  shared ??= createController({
    online: createOnline({ url: SYNC_URL, key: SYNC_KEY }),
    repo: repository(),
    exportText: exportNow,
    isOnline: () => navigator.onLine !== false,
    doc: document,
    win: window,
    hasSession,
  })
  return shared
}

export const start = () => controller().start()
