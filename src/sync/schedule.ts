import { SessionEnded } from './types'

// When to sync (PRD Part 6, "When"): one sync at a time; 3 seconds after the last change;
// straight away when asked or when the connection returns; after a failure, again in 5
// seconds, then 30, then every 5 minutes. A sign-in that has ended stops it until resumed.

export type SyncState = 'syncing' | 'done' | 'failed' | 'ended'

export interface Scheduler {
  /** A sync no sooner than `delay` ms from now, and not before the wait after a failure. */
  request(delay?: number): void
  /** Something changed on this phone: sync 3 seconds after the last change. */
  changed(): void
  /** The connection is back: sync now, without waiting out a failure. */
  online(): void
  /** Syncs as soon as the current one (if any) is done. True if that sync worked. */
  syncNow(): Promise<boolean>
  /** Signed in again after the sign-in ended. */
  resume(): void
  stop(): void
}

export const WAITS = [5_000, 30_000, 300_000]
export const AFTER_CHANGE = 3_000

export function createScheduler(opts: { run: () => Promise<unknown>; onState?: (s: SyncState) => void }): Scheduler {
  let running = false
  let again = false
  let failures = 0
  let notBefore = 0
  let ended = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let dueAt = Infinity
  let changeTimer: ReturnType<typeof setTimeout> | null = null
  /** Waiting for the next sync to start and finish. */
  let waiters: ((ok: boolean) => void)[] = []
  /** Waiting for the sync that's running now. */
  let current: ((ok: boolean) => void)[] = []

  const clear = () => {
    if (timer) clearTimeout(timer)
    timer = null
    dueAt = Infinity
  }

  function at(time: number) {
    if (stopped || ended) return
    if (timer && dueAt <= time) return
    clear()
    dueAt = time
    timer = setTimeout(() => {
      timer = null
      dueAt = Infinity
      kick()
    }, Math.max(0, time - Date.now()))
  }

  function kick() {
    if (stopped || ended) return
    if (running) {
      again = true
      return
    }
    running = true
    current = waiters
    waiters = []
    opts.onState?.('syncing')
    opts.run().then(
      () => finish(null),
      (err: unknown) => finish(err),
    )
  }

  function finish(err: unknown) {
    running = false
    const done = current
    current = []
    if (!err) {
      failures = 0
      notBefore = 0
      opts.onState?.('done')
      done.forEach((w) => w(true))
      if (again || waiters.length) {
        again = false
        kick()
      }
      return
    }
    again = false
    if (err instanceof SessionEnded) {
      ended = true
      clear()
      opts.onState?.('ended')
      ;[...done, ...waiters].forEach((w) => w(false))
      waiters = []
      return
    }
    const wait = WAITS[Math.min(failures, WAITS.length - 1)]
    failures++
    notBefore = Date.now() + wait
    opts.onState?.('failed')
    done.forEach((w) => w(false))
    if (waiters.length) kick()
    else at(notBefore)
  }

  return {
    request(delay = 0) {
      at(Math.max(Date.now() + delay, notBefore))
    },
    changed() {
      if (stopped || ended) return
      if (changeTimer) clearTimeout(changeTimer)
      changeTimer = setTimeout(() => {
        changeTimer = null
        at(Math.max(Date.now(), notBefore))
      }, AFTER_CHANGE)
    },
    online() {
      notBefore = 0
      at(Date.now())
    },
    syncNow() {
      if (stopped || ended) return Promise.resolve(false)
      const p = new Promise<boolean>((resolve) => waiters.push(resolve))
      if (running) again = true
      else {
        clear()
        kick()
      }
      return p
    },
    resume() {
      ended = false
      failures = 0
      notBefore = 0
      at(Date.now())
    },
    stop() {
      stopped = true
      clear()
      if (changeTimer) clearTimeout(changeTimer)
      ;[...waiters, ...current].forEach((w) => w(false))
      waiters = []
      current = []
    },
  }
}
