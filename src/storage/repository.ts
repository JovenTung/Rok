import { countsOf } from '../workout/counts'
import * as days from './days'
import * as plates from './plates'
import { MAX_PERSON_NAME, V1_COPY_KEY } from './migrate'
import { stamp } from './stamp'
import type { DateKey, DayLog, DaySync, DayStore, Exercise, PlateColour, SessionType, SetCounts, ThemeSetting, Workout } from './types'
import type { RemoteWorkout, WorkoutStore } from './workouts'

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
  /** Deletes a day's workout. `changedAt` is when that counts from: now, or the last edit for one emptied on leaving. */
  removeWorkout(date: DateKey, changedAt?: number): Promise<void>
  /** Applies what arrived from the online copy for a workout while it was open. Call once the screen has saved on leaving. */
  releaseHeld(date: DateKey): Promise<void>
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

  /** Changes the online backup notes kept with the days, and saves them at once. Notes nothing in the outbox. */
  updateSync(change: (s: DaySync) => DaySync): void
  /**
   * First sign-in: the merged days, plates and sync notes replace the store, saved at once and
   * noting nothing more; then the set counts are rebuilt from the merged workouts.
   */
  adoptMerged(next: DayStore): Promise<void>
  /** The day whose workout is open on screen (or was, when the phone closed the app). */
  openDate(): DateKey | null
  /**
   * Applies days received from the online copy and moves the days cursor, saved at once in
   * one write. A day waiting to be sent keeps whichever version is later. Returns the days that changed.
   */
  applyRemoteDays(rows: readonly RemoteDay[], cursor: string): DateKey[]
  /** Applies the plate list received from the online copy (same rules as days), and moves the plates cursor. */
  applyRemotePlates(row: { types: SessionType[]; at: number } | null, cursor: string): void
  /** The name saved with the account, unless a change made here is still waiting to be sent. */
  applyRemoteName(name: string | undefined): void
  /** Forgets outbox entries that are still exactly as they were sent. */
  settleOutbox(sent: readonly { key: string; at: number }[]): void
  /**
   * Applies workouts received from the online copy and moves the cursor. The workout open
   * on screen is held back until it closes. Counts follow, and prepared workouts go stale.
   */
  applyRemoteWorkouts(rows: readonly RemoteWorkout[], cursor: string): Promise<DateKey[]>
  /** Applies exercises received from the online copy and moves the cursor. */
  applyRemoteExercises(rows: readonly Exercise[], cursor: string): Promise<void>
}

/** A day from the online copy: `day` is null when it was cleared there. */
export interface RemoteDay {
  date: DateKey
  day: DayLog | null
  at: number
}

const sameDay = (a: DayLog | undefined, b: DayLog | null) =>
  !a ? !b : !!b && a.gym === b.gym && a.boulder === b.boulder && a.source === b.source && a.updatedAt === b.updatedAt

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

/**
 * Notes in the outbox what changed between two day stores, for online backup: each day
 * that changed or was cleared, the plates, and the name. The theme and the split choice
 * stay on this phone. The note goes inside the store, so one write saves both.
 */
export function noteChanges(prev: DayStore, next: DayStore): DayStore {
  let outbox: Record<string, number> | null = null
  const note = (key: string) => ((outbox ??= { ...prev.sync?.outbox })[key] = stamp())
  if (prev.days !== next.days) {
    for (const k in next.days) if (next.days[k] !== prev.days[k]) note(`day:${k}`)
    for (const k in prev.days) if (!(k in next.days)) note(`day:${k}`)
  }
  const platesAt = prev.types !== next.types ? note('plates') : undefined
  if ((prev.settings.name ?? '') !== (next.settings.name ?? '')) note('name')
  if (!outbox) return next
  return { ...next, sync: { ...prev.sync, outbox, ...(platesAt ? { platesAt } : {}) } }
}

const afterPaint: Schedule = (fn) => requestAnimationFrame(() => setTimeout(fn, 0))

export function createRepository(storage: Storage, schedule: Schedule = afterPaint, openStore: OpenStore = openDefaultStore): Repository {
  let store: DayStore | null = null
  let dirty = false
  let scheduled = false
  const listeners = new Set<() => void>()

  const current = () => {
    if (!store) {
      store = days.loadDayStore(storage)
      // Changes here are stamped later than anything already saved or received.
      let top = Math.max(store.sync?.seen ?? 0, store.sync?.platesAt ?? 0)
      for (const k in store.days) top = Math.max(top, store.days[k].updatedAt)
      stamp.raise(top)
    }
    return store
  }
  /** A change received from online at `at`: remembered, and every later change here is stamped after it. */
  const seenAt = (sync: DayStore['sync'], ats: readonly number[]) => {
    const top = Math.max(sync?.seen ?? 0, ...ats.filter(Number.isFinite))
    stamp.raise(top)
    return top > 0 ? { seen: top } : {}
  }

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
    store = noteChanges(current(), next)
    dirty = true
    changed()
  }

  /** Replaces the store without noting anything to send, and saves it at once. */
  function put(next: DayStore) {
    store = next
    dirty = true
    changed()
    flush()
  }

  /** Remembers the newest change received with the workouts or exercises, saved with the days. */
  function noteSeen(ats: readonly number[]) {
    const cur = current()
    const seen = seenAt(cur.sync, ats)
    if (seen.seen !== undefined && seen.seen !== cur.sync?.seen) put({ ...cur, sync: { outbox: {}, ...cur.sync, ...seen } })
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

  /** The day whose workout is open on screen (or was, when the phone closed the app). */
  function openDate(): DateKey | null {
    const o = readJson(storage, OPEN_KEY) as { date?: unknown } | undefined
    return typeof o?.date === 'string' ? o.date : null
  }

  /** After workouts changed from elsewhere: their counts, and a new counts object so prepared workouts are made again. */
  async function refreshCounts(dates: readonly DateKey[]) {
    if (!dates.length) return
    const s = await workouts()
    for (const d of dates) setDayCounts(d, countsOf(await s.load(d)))
    counts = { ...counts }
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
    tapGym: (key, type) => update(days.tapGym(current(), key, type, stamp())),
    toggleBoulder: (key) => update(days.toggleBoulder(current(), key, stamp())),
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
      if (day?.source === 'strong') update({ ...cur, days: { ...cur.days, [workout.date]: { ...day, source: 'manual', updatedAt: stamp() } } })
      return opened ? opened.save(workout, plateId, changedIds) : workouts().then((s) => s.save(workout, plateId, changedIds))
    },
    removeWorkout(date, changedAt) {
      setDayCounts(date, null)
      // Started now, like a save, so it's written before anything queued after it.
      return opened ? opened.remove(date, changedAt) : workouts().then((s) => s.remove(date, changedAt))
    },
    releaseHeld(date) {
      const release = (s: WorkoutStore) => s.releaseHeld(date).then(refreshCounts)
      return opened ? release(opened) : workouts().then(release)
    },
    replaceDays(next) {
      // A backup file's own sync notes (if any) mean nothing on this phone.
      update({ ...next, sync: current().sync })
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
      // Deleted from this phone only: nothing to send, and no account it belongs to any more.
      store = { ...days.emptyStore(), settings: { theme: current().settings.theme, splitChosen: false } }
      dirty = true
      changed()
      flush()
    },
    updateSync(change) {
      const cur = current()
      put({ ...cur, sync: change(cur.sync ?? { outbox: {} }) })
    },
    async adoptMerged(next) {
      put(next)
      const s = await workouts()
      touched.clear()
      const built = await s.allCounts()
      // A day saved while they were counted is newer than what was read.
      for (const d of touched) {
        if (counts[d]) built[d] = counts[d]
        else delete built[d]
      }
      counts = built
      countsDirty = true
      changed()
      flush()
    },
    openDate,
    applyRemoteDays(rows, cursor) {
      const cur = current()
      const outbox = { ...cur.sync?.outbox }
      let next: Record<DateKey, DayLog> | null = null
      const touched: DateKey[] = []
      for (const r of rows) {
        const key = `day:${r.date}`
        const local = (next ?? cur.days)[r.date]
        const waiting = outbox[key]
        if (waiting !== undefined) {
          if ((local ? local.updatedAt : waiting) > r.at) continue
          delete outbox[key]
        }
        if (sameDay(local, r.day)) continue
        next ??= { ...cur.days }
        if (r.day) next[r.date] = r.day
        else delete next[r.date]
        touched.push(r.date)
      }
      put({ ...cur, ...(next ? { days: next } : {}), sync: { ...cur.sync, outbox, ...seenAt(cur.sync, rows.map((r) => r.at)), cursors: { ...cur.sync?.cursors, days: cursor } } })
      return touched
    },
    applyRemotePlates(row, cursor) {
      const cur = current()
      const outbox = { ...cur.sync?.outbox }
      let types = cur.types
      let platesAt = cur.sync?.platesAt
      const waiting = outbox.plates
      if (row && !(waiting !== undefined && (platesAt ?? waiting) > row.at)) {
        delete outbox.plates
        // A plate a day here still uses comes back, archived, so the day keeps its name and colour.
        const used = new Set(Object.values(cur.days).map((d) => d.gym))
        const back = cur.types.filter((t) => used.has(t.id) && !row.types.some((r) => r.id === t.id)).map((t) => ({ ...t, archived: true }))
        types = [...row.types, ...back]
        platesAt = row.at
        if (back.length) platesAt = outbox.plates = stamp()
      }
      put({ ...cur, types, sync: { ...cur.sync, outbox, ...(platesAt ? { platesAt } : {}), ...seenAt(cur.sync, row ? [row.at] : []), cursors: { ...cur.sync?.cursors, plates: cursor } } })
    },
    applyRemoteName(given) {
      const cur = current()
      if (cur.sync?.outbox.name !== undefined) return
      const name = (given ?? '').trim().slice(0, MAX_PERSON_NAME)
      if (name === (cur.settings.name ?? '')) return
      const { name: _, ...rest } = cur.settings
      put({ ...cur, settings: name ? { ...rest, name } : rest })
    },
    async applyRemoteWorkouts(rows, cursor) {
      const s = await workouts()
      const hold = openDate()
      const released = hold === null ? await s.releaseHeld(null) : []
      const dates = await s.applyRemoteWorkouts(rows, cursor, hold)
      noteSeen(rows.map((r) => r.at))
      await refreshCounts([...released, ...dates])
      return dates
    },
    async applyRemoteExercises(rows, cursor) {
      const s = await workouts()
      const changedIds = await s.applyRemoteExercises(rows, cursor)
      noteSeen(rows.map((e) => e.updatedAt ?? 0))
      if (changedIds.length) {
        counts = { ...counts }
        changed()
      }
    },
    settleOutbox(sent) {
      const cur = current()
      const outbox = cur.sync?.outbox
      if (!outbox) return
      let next: Record<string, number> | null = null
      for (const s of sent) {
        if (outbox[s.key] !== s.at) continue
        next ??= { ...outbox }
        delete next[s.key]
      }
      if (next) put({ ...cur, sync: { ...cur.sync!, outbox: next } })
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
