import * as days from './days'
import type { DateKey, DayStore, GymType, ThemeSetting } from './types'

// The one storage facade. The UI reads snapshots and calls these methods; it never
// touches localStorage (or later IndexedDB) itself, so sync can be added here alone.
//
// Edits change the in-memory snapshot and notify straight away, so the calendar
// updates in the same frame as the tap. The write to storage happens after the
// frame is painted, coalesced, and is flushed at once when the app is hidden.

export interface Repository {
  getDays(): DayStore
  subscribe(fn: () => void): () => void
  tapGym(key: DateKey, type: GymType): void
  toggleBoulder(key: DateKey): void
  setThemeSetting(theme: ThemeSetting): void
  flush(): void
}

type Schedule = (fn: () => void) => void

const afterPaint: Schedule = (fn) => requestAnimationFrame(() => setTimeout(fn, 0))

export function createRepository(storage: Storage, schedule: Schedule = afterPaint): Repository {
  let store: DayStore | null = null
  let dirty = false
  let scheduled = false
  const listeners = new Set<() => void>()

  const current = () => (store ??= days.loadDayStore(storage))

  function flush() {
    scheduled = false
    if (!dirty || !store) return
    dirty = false
    if (!days.saveDayStore(storage, store)) console.warn('Rok: could not save days to this device')
  }

  function update(next: DayStore) {
    store = next
    dirty = true
    listeners.forEach((fn) => fn())
    if (!scheduled) {
      scheduled = true
      schedule(flush)
    }
  }

  return {
    getDays: current,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    tapGym: (key, type) => update(days.tapGym(current(), key, type, Date.now())),
    toggleBoulder: (key) => update(days.toggleBoulder(current(), key, Date.now())),
    setThemeSetting: (theme) => update(days.setThemeSetting(current(), theme)),
    flush,
  }
}

let shared: Repository | undefined

/** The app's repository, backed by localStorage and flushed when the app is hidden. */
export function repository(): Repository {
  if (shared) return shared
  const repo = (shared = createRepository(localStorage))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') repo.flush()
  })
  addEventListener('pagehide', () => repo.flush())
  return repo
}
