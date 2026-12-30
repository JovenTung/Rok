import { countsOf } from '../workout/counts'
import * as days from './days'
import * as plates from './plates'
import { MAX_PERSON_NAME, V1_COPY_KEY } from './migrate'
import type { DateKey, DayLog, DayStore, Exercise, PlateColour, SessionType, SetCounts, ThemeSetting, Workout } from './types'
import type { WorkoutStore } from './workouts'

// The one storage facade. The UI reads snapshots and calls these methods; it never
// touches localStorage (or later IndexedDB) itself, so sync can be added here alone.
//
// Edits change the in-memory snapshot and notify straight away, so the calendar
// updates in the same frame as the tap. The write to storage happens after the
// frame is painted, coalesced, and is flushed at once when the app is hidden.
//
// Workouts live in IndexedDB (workouts.ts, loaded on first use). Their write starts
// inside the tap that made it. A small per-day count of exercises and sets is kept
// here in localStorage as well, so the tray can say "2 exercises, 5 sets" in the
// first frame; IndexedDB stays the truth and corrects it whenever a day is loaded.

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

  /** Per day: [exercises with sets, sets]. */
  getSetCounts(): SetCounts
  setDayCounts(date: DateKey, counts: [number, number] | null): void
  /** The workout store, opened once. */
  workouts(): Promise<WorkoutStore>
  loadWorkout(date: DateKey): Promise<Workout | null>
  /** Saves at once (the store must be open for the write to start inside the tap). */
  saveWorkout(workout: Workout, plateId: string | null, changed: readonly string[]): Promise<void>
  removeWorkout(date: DateKey): Promise<void>
  /** Remembers which workout is open, so it can come back if the phone kills the app. */
  /** Replaces every day, plate and setting (restoring a backup), and saves at once. */
  replaceDays(next: DayStore): void
  /** Replaces every day's set counts (restoring a backup), and saves at once. */
  replaceCounts(next: SetCounts): void
  markOpen(date: DateKey, now: number): void
  clearOpen(): void
  openOnLaunch(now: number): DateKey | null

  /** The optional name on the profile, up to 24 characters. Blank forgets it. */
  setName(text: string): void
  /** Writes a Strong import: its exercises and workouts, then its days, saved at once. */
  importStrong(plan: { days: Record<DateKey, DayLog>; workouts: readonly Workout[]; exercises: readonly Exercise[] }): Promise<void>
  /** Deletes all training on this phone: days, plates, name, workouts, exercises, counts and old copies. Keeps the theme. */
  wipe(): Promise<void>
}

export const SETS_KEY = 'rok.sets'
export const OPEN_KEY = 'rok.open'
/** How long an open workout is brought back after the app was killed. */
export const REOPEN_FOR_MS = 3 * 3600_000

type OpenStore = () => Promise<WorkoutStore>
const openDefaultStore: OpenStore = () => import('./workouts').then((m) => m.openWorkoutStore())

function readJson(storage: Storage, key: string): unknown {
  try {
    const raw = storage.getItem(key)
    return raw === null ? undefined : JSON.parse(raw)
  } catch {
    return undefined
  }
}

function writeJson(storage: Storage, key: string, value: unknown) {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(value))
  } catch {
    console.warn('Rok: could not save to this device')
  }
}

const isCounts = (x: unknown): x is SetCounts => typeof x === 'object' && x !== null && !Array.isArray(x)

/** A short random id. Not crypto.randomUUID: that is missing on plain http, like the phone dev URL. */
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

type Schedule = (fn: () => void) => void

const afterPaint: Schedule = (fn) => requestAnimationFrame(() => setTimeout(fn, 0))

export function createRepository(storage: Storage, schedule: Schedule = afterPaint, openStore: OpenStore = openDefaultStore): Repository {
  let store: DayStore | null = null
  let dirty = false
  let scheduled = false
  const listeners = new Set<() => void>()

  const current = () => (store ??= days.loadDayStore(storage))

  const storedCounts = readJson(storage, SETS_KEY)
  let counts: SetCounts = isCounts(storedCounts) ? storedCounts : {}
  let countsDirty = false
  /** Days whose count was set in this session: newer than anything a rebuild reads. */
  const touched = new Set<DateKey>()
  let opening: Promise<WorkoutStore> | null = null
  let opened: WorkoutStore | null = null

  function flush() {
    scheduled = false
    if (countsDirty) {
      countsDirty = false
      writeJson(storage, SETS_KEY, counts)
    }
    if (!dirty || !store) return
    dirty = false
    if (!days.saveDayStore(storage, store)) console.warn('Rok: could not save days to this device')
  }

  function changed() {
    listeners.forEach((fn) => fn())
    if (!scheduled) {
      scheduled = true
      schedule(flush)
    }
  }

  function update(next: DayStore) {
    if (next === store) return
    store = next
    dirty = true
    changed()
  }

  function setDayCounts(date: DateKey, c: [number, number] | null) {
    const was = counts[date]
    const none = !c || c[1] === 0
    touched.add(date)
    if (none ? !was : was && was[0] === c[0] && was[1] === c[1]) return
    const next = { ...counts }
    if (none) delete next[date]
    else next[date] = c
    counts = next
    countsDirty = true
    changed()
  }

  function workouts() {
    return (opening ??= openStore().then(async (s) => {
      opened = s
      // Counts never stored on this device (or wiped): build them all from IndexedDB once.
      if (!isCounts(storedCounts)) {
        const built = await s.allCounts()
        for (const d of touched) {
          if (counts[d]) built[d] = counts[d]
          else delete built[d]
        }
        counts = built
        countsDirty = true
        changed()
      }
      return s
    }))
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

    getSetCounts: () => counts,
    setDayCounts,
    workouts,
    async loadWorkout(date) {
      const w = await (await workouts()).load(date)
      setDayCounts(date, countsOf(w))
      return w
    },
    saveWorkout(workout, plateId, changedIds) {
      setDayCounts(workout.date, countsOf(workout))
      // Sets logged or changed on an imported day: a later import leaves the day alone.
      const cur = current()
      const day = cur.days[workout.date]
      if (day?.source === 'strong') update({ ...cur, days: { ...cur.days, [workout.date]: { ...day, source: 'manual', updatedAt: Date.now() } } })
      return opened ? opened.save(workout, plateId, changedIds) : workouts().then((s) => s.save(workout, plateId, changedIds))
    },
    async removeWorkout(date) {
      setDayCounts(date, null)
      await (await workouts()).remove(date)
    },
    replaceDays(next) {
      update(next)
      flush()
    },
    replaceCounts(next) {
      counts = next
      countsDirty = true
      touched.clear()
      for (const d of Object.keys(next)) touched.add(d)
      changed()
      flush()
    },
    markOpen: (date, now) => writeJson(storage, OPEN_KEY, { date, at: now }),
    clearOpen: () => writeJson(storage, OPEN_KEY, null),
    setName(text) {
      const cur = current()
      const name = text.slice(0, MAX_PERSON_NAME)
      const { name: _, ...rest } = cur.settings
      if (name === (cur.settings.name ?? '') || (!name.trim() && cur.settings.name === undefined)) return
      update({ ...cur, settings: name.trim() ? { ...rest, name } : rest })
    },
    async importStrong(plan) {
      await (await workouts()).importWorkouts(plan.workouts, plan.exercises)
      for (const w of plan.workouts) setDayCounts(w.date, countsOf(w))
      const cur = current()
      update({ ...cur, days: { ...cur.days, ...plan.days }, settings: { ...cur.settings, splitChosen: true } })
      flush()
    },
    async wipe() {
      await (await workouts()).clearAll()
      counts = {}
      countsDirty = true
      touched.clear()
      for (const key of [V1_COPY_KEY, days.BROKEN_KEY, OPEN_KEY]) writeJson(storage, key, null)
      update({ ...days.emptyStore(), settings: { theme: current().settings.theme, splitChosen: false } })
      flush()
    },
    openOnLaunch(now) {
      const o = readJson(storage, OPEN_KEY) as { date?: unknown; at?: unknown } | undefined
      const fresh = typeof o?.at === 'number' && now - o.at >= 0 && now - o.at < REOPEN_FOR_MS
      return fresh && typeof o.date === 'string' ? o.date : null
    },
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
