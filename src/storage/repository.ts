import * as days from './days'
import * as plates from './plates'
import type { DateKey, DayStore, PlateColour, SessionType, ThemeSetting } from './types'

// The one storage facade. The UI reads snapshots and calls these methods; it never
// touches localStorage (or later IndexedDB) itself, so sync can be added here alone.
//
// Edits change the in-memory snapshot and notify straight away, so the calendar
// updates in the same frame as the tap. The write to storage happens after the
// frame is painted, coalesced, and is flushed at once when the app is hidden.

export interface Repository {
  getDays(): DayStore
  subscribe(fn: () => void): () => void
  tapGym(key: DateKey, type: string): void
  toggleBoulder(key: DateKey): void
  setThemeSetting(theme: ThemeSetting): void
  renamePlate(id: string, text: string): void
  settleName(id: string, before: string): void
  recolourPlate(id: string, colour: PlateColour): void
  /** Adds a plate and returns its new id. */
  addPlate(): string
  removePlate(id: string): void
  chooseSplit(index: number): void
  restorePlates(types: SessionType[]): void
  markSplitChosen(): void
  flush(): void
}

/** A short random id. Not crypto.randomUUID: that is missing on plain http, like the phone dev URL. */
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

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
    if (next === store) return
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
    renamePlate: (id, text) => update(plates.renamePlate(current(), id, text)),
    settleName: (id, before) => update(plates.settleName(current(), id, before)),
    recolourPlate: (id, colour) => update(plates.recolourPlate(current(), id, colour)),
    addPlate() {
      const id = newId()
      update(plates.addPlate(current(), id))
      return id
    },
    removePlate: (id) => update(plates.removePlate(current(), id)),
    chooseSplit: (index) => update(plates.chooseSplit(current(), index)),
    restorePlates: (types) => update(plates.restorePlates(current(), types)),
    markSplitChosen: () => update(plates.markSplitChosen(current())),
    flush,
  }
}

type Target = Pick<EventTarget, 'addEventListener'>

/** Saves straight away when the app is sent to the background or closed, so a quick tap is never lost. */
export function flushWhenHidden(repo: Repository, doc: Target & { visibilityState: DocumentVisibilityState }, win: Target): void {
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') repo.flush()
  })
  win.addEventListener('pagehide', () => repo.flush())
}

let shared: Repository | undefined

/** The app's repository, backed by localStorage and flushed when the app is hidden. */
export function repository(): Repository {
  if (shared) return shared
  shared = createRepository(localStorage)
  flushWhenHidden(shared, document, window)
  return shared
}
