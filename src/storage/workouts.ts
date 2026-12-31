import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb'
import { countsOf, topSetOf, type Last } from '../workout/prefill'
import { cleanName } from '../workout/suggest'
import { DB_NAME } from './db'
import { SEED_EXERCISES } from './seedExercises'
import { stamp } from './stamp'
import type { DateKey, Exercise, SetCounts, SetEntry, TopSet, Workout, WorkoutItem } from './types'

// Workouts and exercises live in IndexedDB: years of sets are too much to rewrite in
// localStorage on every tap. Each save is one transaction, started inside the tap, so a
// set is on its way to disk the moment it's logged. Only the repository uses this file.
//
// Online backup (version 2): every write that changes a workout or an exercise also puts
// its key in the outbox, in the same transaction, so a change and its note are saved
// together or not at all. `meta` keeps what sync needs to remember, such as cursors.

/** A change not yet backed up: 'workout:YYYY-MM-DD' or 'exercise:<id>', and the stamp of its latest change. */
export interface OutboxEntry {
  key: string
  at: number
  /** For a removed workout: when the removal counts from (the last edit, for one emptied on leaving). */
  changedAt?: number
}

/** A workout from the online copy: `workout` is null when it was removed there. */
export interface RemoteWorkout {
  date: DateKey
  workout: Workout | null
  at: number
}

/** A waiting change with its record as it is now: undefined when the workout was removed. */
export interface Waiting extends OutboxEntry {
  record: Workout | Exercise | undefined
}

interface RokDB extends DBSchema {
  exercises: { key: string; value: Exercise }
  workouts: { key: DateKey; value: Workout }
  topSets: { key: [string, DateKey]; value: TopSet; indexes: { date: DateKey } }
  outbox: { key: string; value: OutboxEntry }
  meta: { key: string; value: unknown }
}

const DB_VERSION = 2
const HELD = 'held:'
/** The ids of every set a day's workout has had here since it was last closed: a set deleted here isn't new. */
const HAD = 'had:'
const sameSets = (a: SetEntry[], b: SetEntry[]) => a.length === b.length && a.every((s, i) => s.id === b[i].id && s.kg === b[i].kg && s.reps === b[i].reps && s.at === b[i].at)
/** Same workout, whatever order its fields were written in. */
const sameWorkout = (a: Workout, b: Workout | null) =>
  !!b && a.updatedAt === b.updatedAt && a.items.length === b.items.length && a.items.every((i, k) => i.exerciseId === b.items[k].exerciseId && sameSets(i.sets, b.items[k].sets))
const sameExercise = (a: Exercise | undefined, b: Exercise) =>
  !!a &&
  a.name === b.name &&
  a.area === b.area &&
  a.step === b.step &&
  a.lastUsedAt === b.lastUsedAt &&
  !a.deleted === !b.deleted &&
  a.updatedAt === b.updatedAt &&
  a.types.length === b.types.length &&
  a.types.every((t, i) => t === b.types[i])
type Notes = { put(e: OutboxEntry): unknown }
const putWorkoutNote = (outbox: Notes, date: DateKey, changedAt?: number) =>
  void outbox.put({ key: `workout:${date}`, at: stamp(), ...(changedAt !== undefined ? { changedAt } : {}) })
const putExerciseNote = (outbox: Notes, id: string) => void outbox.put({ key: `exercise:${id}`, at: stamp() })

export { DB_NAME }
const STRICT = { durability: 'strict' } as const

export interface WorkoutStore {
  /** Every exercise, from memory. */
  exercises(): Exercise[]
  exercise(id: string): Exercise | undefined
  load(date: DateKey): Promise<Workout | null>
  /**
   * Writes the whole workout, and for each changed exercise its top set for the day,
   * the plate it was logged under and when. One transaction, started before returning.
   */
  save(workout: Workout, plateId: string | null, changed: readonly string[]): Promise<void>
  /** Deletes a day's workout and its top sets. `changedAt` is when the removal counts from (default now). */
  remove(date: DateKey, changedAt?: number): Promise<void>
  /** The exercise's sets from the most recent workout before `date` that has it. */
  lastBefore(exerciseId: string, date: DateKey): Promise<Last | null>
  /** The heaviest weight lifted for at least one rep before `date`. */
  bestBefore(exerciseId: string, date: DateKey): Promise<number | null>
  latestTop(ids: readonly string[]): Promise<Map<string, TopSet>>
  topSet(exerciseId: string, date: DateKey): Promise<TopSet | undefined>
  /** Every top set from `date` on: what the progress screen charts. */
  topSetsSince(date: DateKey): Promise<TopSet[]>
  /** The exercise with that name (ignoring case), or a new one. Shows at once; saved in the background. */
  createExercise(name: string, now: number): Exercise
  /** Renames everywhere. An empty name or one another exercise has (even a deleted one) is refused. */
  renameExercise(id: string, name: string): Exercise
  /** The exercise with this name, ignoring case and spaces, deleted ones too. */
  named(name: string): Exercise | undefined
  /** How much the weight steppers move, and what it trains. */
  updateExercise(id: string, patch: Partial<Pick<Exercise, 'step' | 'area'>>): Exercise
  /** Hides it from lists and suggestions. Its sets stay in their workouts. */
  deleteExercise(id: string): void
  restoreExercise(id: string): void
  /**
   * Moves every session of `from` to `into` (a day with both becomes one list of sets),
   * then deletes `from`. Returns the days that changed.
   */
  combineExercises(from: string, into: string): Promise<DateKey[]>
  /** The exercise's sessions before `before` (or all), newest first, at most `limit`. */
  sessionsOf(exerciseId: string, before: DateKey | null, limit: number): Promise<{ date: DateKey; sets: SetEntry[] }[]>
  /** The heaviest set ever: heaviest weight, then most reps, then the latest day. */
  bestOf(exerciseId: string): Promise<TopSet | null>
  /** Writes an import: its exercises, and its workouts over any on those days, with fresh top sets. */
  importWorkouts(workouts: readonly Workout[], exercises: readonly Exercise[]): Promise<void>
  /** Deletes every workout and goes back to the built-in exercises. */
  clearAll(): Promise<void>
  allCounts(): Promise<SetCounts>
  /** Every workout, oldest first (for a backup). */
  allWorkouts(): Promise<Workout[]>
  /** Replaces every exercise and workout, and rebuilds the top sets, in one transaction (restoring a backup). */
  replaceAll(exercises: readonly Exercise[], workouts: readonly Workout[]): Promise<void>
  /** Sync: every change waiting to be backed up, with its record as it is now. */
  pending(): Promise<Waiting[]>
  /** Sync: how many workouts and exercises are waiting to be backed up. */
  waitingCount(): Promise<number>
  /** Sync: calls `fn` whenever a change starts waiting to be backed up. Returns a way to stop. */
  onNote(fn: () => void): () => void
  /** Sync: forgets the entries that are still exactly as they were sent. */
  settle(sent: readonly OutboxEntry[]): Promise<void>
  /** Sync: the last synced_at received for a table, exactly as the server sent it. */
  cursor(table: 'workouts' | 'exercises'): Promise<string | null>
  /**
   * Sync: applies workouts received from the online copy and moves the cursor, in one
   * transaction. A day waiting to be sent keeps whichever version is later. The day open
   * on screen (`hold`) isn't touched: its row is kept aside until releaseHeld. Returns the days that changed.
   */
  applyRemoteWorkouts(rows: readonly RemoteWorkout[], cursor: string, hold: DateKey | null): Promise<DateKey[]>
  /** Applies rows held back for a day (or every day, with null), now nothing has it open. */
  releaseHeld(date: DateKey | null): Promise<DateKey[]>
  /** Sync: applies exercises received from the online copy and moves the cursor. Returns the ids that changed. */
  applyRemoteExercises(rows: readonly Exercise[], cursor: string): Promise<string[]>
  /**
   * Sync, first sign-in: reads every exercise and workout, lets `merge` decide what to keep
   * and what to send, and writes that with its cursors, all in one transaction, so anything
   * saved while the account was being received is part of it. The workout open on screen
   * (`hold`) is left alone; the merge's version of it waits until it closes. A copy of
   * everything from before (`before`, an export) is kept, unless an earlier merge never finished.
   */
  mergeIn(
    merge: (local: { exercises: Exercise[]; workouts: Workout[] }) => { exercises: Exercise[]; workouts: Workout[]; outbox: OutboxEntry[] },
    cursors: { workouts: string | null; exercises: string | null },
    before: string,
    hold: DateKey | null,
  ): Promise<void>
  /** The merge is written on both sides: the next one may keep a new copy from before. */
  finishMerge(): Promise<void>
  /** The export kept from before the last merge, if any. */
  beforeMerge(): Promise<string | null>
  /** The account is gone: nothing waits to be sent, and nothing has been received. The training stays. */
  forgetSync(): Promise<void>
  /** How many workout writes have started: changes whenever a set, a workout or a day's top sets might have. */
  writes(): number
  /** Resolves once every write started so far has finished. */
  flushed(): Promise<void>
  close(): void
}

const newId = (now: number) => 'x' + now.toString(36) + Math.random().toString(36).slice(2, 7)
const upTo = (id: string, date: DateKey) => IDBKeyRange.bound([id, ''], [id, date], false, true)
const all = (id: string) => IDBKeyRange.bound([id, ''], [id, '￿'])

export async function openWorkoutStore(name = DB_NAME): Promise<WorkoutStore> {
  const db: IDBPDatabase<RokDB> = await openDB<RokDB>(name, DB_VERSION, {
    upgrade(db, old, _new, tx) {
      if (old < 1) {
        db.createObjectStore('exercises', { keyPath: 'id' })
        db.createObjectStore('workouts', { keyPath: 'date' })
        db.createObjectStore('topSets', { keyPath: ['exerciseId', 'date'] }).createIndex('date', 'date')
        for (const e of SEED_EXERCISES) void tx.objectStore('exercises').put({ ...e, types: [] })
      }
      if (old < 2) {
        db.createObjectStore('outbox', { keyPath: 'key' })
        db.createObjectStore('meta')
      }
    },
    blocking() {
      // A newer version is waiting in another tab: step aside rather than block it.
      db.close()
    },
  })

  const cache = new Map((await db.getAll('exercises')).map((e) => [e.id, e]))
  const pending = new Set<Promise<unknown>>()
  let writes = 0
  // Sync listens for changes starting to wait (not for rows received or settled), and
  // syncs a few seconds later, by when the transaction that noted them has finished.
  const listeners = new Set<() => void>()
  let telling = false
  const noted = () => {
    if (telling || !listeners.size) return
    telling = true
    queueMicrotask(() => {
      telling = false
      listeners.forEach((fn) => fn())
    })
  }
  const noteWorkout = (outbox: Notes, date: DateKey, changedAt?: number) => {
    putWorkoutNote(outbox, date, changedAt)
    noted()
  }
  const noteExercise = (outbox: Notes, id: string) => {
    putExerciseNote(outbox, id)
    noted()
  }
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.add(p)
    const done = () => pending.delete(p)
    p.then(done, done)
    return p
  }
  /** Saves a changed exercise with a new stamp, noting it in the outbox in the same transaction. */
  const putExercise = (changed: Exercise) => {
    const e = { ...changed, updatedAt: stamp() }
    cache.set(e.id, e)
    const tx = db.transaction(['exercises', 'outbox'], 'readwrite', STRICT)
    void tx.objectStore('exercises').put(e)
    noteExercise(tx.objectStore('outbox'), e.id)
    void track(tx.done)
    return e
  }
  const byName = (n: string) => {
    const lower = n.trim().replace(/\s+/g, ' ').toLowerCase()
    for (const e of cache.values()) if (e.name.toLowerCase() === lower) return e
    return undefined
  }
  const undeleted = (e: Exercise): Exercise => {
    const { deleted: _, ...rest } = e
    return rest
  }
  const putTops = (tops: { put(t: TopSet): unknown }, w: Workout) => {
    for (const item of w.items) {
      const top = topSetOf(item.sets)
      if (top) void tops.put({ exerciseId: item.exerciseId, date: w.date, kg: top.kg, reps: top.reps })
    }
  }

  /** The sets each day's workout has had in this visit, as opened and saved (see HAD). */
  const had = new Map<DateKey, Set<string>>()
  const known = (date: DateKey, w: Workout | null | undefined) => {
    const ids = had.get(date) ?? new Set<string>()
    for (const item of w?.items ?? []) for (const x of item.sets) ids.add(x.id)
    had.set(date, ids)
    return ids
  }
  /**
   * Notes the sets a day's workout has had, with the version just saved. In a transaction of
   * its own, so the save never waits for it: if the app is killed in between, only this goes.
   */
  function remember(date: DateKey, w: Workout) {
    const ids = known(date, w)
    void track(
      (async () => {
        const tx = db.transaction('meta', 'readwrite')
        const was = ((await tx.store.get(HAD + date)) as string[] | undefined) ?? []
        void tx.store.put([...new Set([...was, ...ids])], HAD + date)
        await tx.done
      })(),
    )
  }

  type SyncTx = IDBPTransaction<RokDB, ('workouts' | 'topSets' | 'outbox' | 'meta')[], 'readwrite'>
  /** One received workout, by the rule: a day waiting here keeps whichever version is later. True if it changed the day. */
  async function applyWorkout(tx: SyncTx, r: RemoteWorkout): Promise<boolean> {
    const key = `workout:${r.date}`
    const local = await tx.objectStore('workouts').get(r.date)
    const waiting = await tx.objectStore('outbox').get(key)
    if (waiting) {
      // The same time is this phone's own copy coming back: what's here was changed since
      // (a tidy-up on leaving keeps the last edit's time), so it stays and is still sent.
      if ((local ? local.updatedAt : (waiting.changedAt ?? waiting.at)) >= r.at) return false
      void tx.objectStore('outbox').delete(key)
    }
    if (local ? sameWorkout(local, r.workout) : !r.workout) return false
    const tops = tx.objectStore('topSets')
    for (const k of await tops.index('date').getAllKeys(r.date)) void tops.delete(k)
    if (r.workout) {
      void tx.objectStore('workouts').put(r.workout)
      putTops(tops, r.workout)
    } else void tx.objectStore('workouts').delete(r.date)
    return true
  }

  /**
   * A row held back while its workout was open here, applied once it's closed. Usually the
   * normal rule. But when each side has sets the other lacks (or this phone's version would
   * win and the row has sets this phone never had), both sets are kept: sets logged on
   * another phone are never dropped because the workout happened to be open here.
   */
  async function releaseOne(tx: SyncTx, held: RemoteWorkout): Promise<boolean> {
    const key = `workout:${held.date}`
    const local = await tx.objectStore('workouts').get(held.date)
    const waiting = await tx.objectStore('outbox').get(key)
    const localWins = !!waiting && (local ? local.updatedAt : (waiting.changedAt ?? waiting.at)) >= held.at
    const ids = (w: Workout | null | undefined) => new Set(w?.items.flatMap((i) => i.sets.map((x) => x.id)) ?? [])
    const mine = ids(local)
    const theirs = ids(held.workout)
    // Sets this phone has had, even if deleted since (its own copy coming back has those).
    const known = new Set([...mine, ...((await tx.objectStore('meta').get(HAD + held.date)) as string[] | undefined ?? [])])
    const theyAdd = [...theirs].some((id) => !known.has(id))
    const iAdd = [...mine].some((id) => !theirs.has(id))
    if (!held.workout || !theyAdd || !(localWins || iAdd)) return applyWorkout(tx, held)

    const items = (local?.items ?? []).map((i) => ({ exerciseId: i.exerciseId, sets: [...i.sets] }))
    for (const t of held.workout.items) {
      const add = t.sets.filter((x) => !known.has(x.id))
      if (!add.length) continue
      const found = items.find((i) => i.exerciseId === t.exerciseId)
      if (found) found.sets = [...found.sets, ...add].sort((a, b) => a.at - b.at)
      else items.push({ exerciseId: t.exerciseId, sets: add })
    }
    const both: Workout = { date: held.date, items, updatedAt: Math.max(stamp(), (local?.updatedAt ?? 0) + 1, held.at + 1) }
    const tops = tx.objectStore('topSets')
    for (const k of await tops.index('date').getAllKeys(held.date)) void tops.delete(k)
    void tx.objectStore('workouts').put(both)
    putTops(tops, both)
    noteWorkout(tx.objectStore('outbox'), held.date)
    return true
  }

  const store: WorkoutStore = {
    exercises: () => [...cache.values()],
    exercise: (id) => cache.get(id),

    async load(date) {
      const w = (await db.get('workouts', date)) ?? null
      known(date, w)
      return w
    },

    save(workout, plateId, changed) {
      writes++
      const tx = db.transaction(['workouts', 'topSets', 'exercises', 'outbox'], 'readwrite', STRICT)
      void tx.objectStore('workouts').put(workout)
      noteWorkout(tx.objectStore('outbox'), workout.date)
      const tops = tx.objectStore('topSets')
      for (const id of new Set(changed)) {
        const item = workout.items.find((i) => i.exerciseId === id)
        const top = item ? topSetOf(item.sets) : null
        if (top) void tops.put({ exerciseId: id, date: workout.date, kg: top.kg, reps: top.reps })
        else void tops.delete([id, workout.date])

        const ex = cache.get(id)
        if (!ex || !item?.sets.length) continue
        const at = Math.max(ex.lastUsedAt ?? 0, ...item.sets.map((s) => s.at))
        const types = plateId && !ex.types.includes(plateId) ? [...ex.types, plateId] : ex.types
        if (at === ex.lastUsedAt && types === ex.types) continue
        const next = { ...ex, types, lastUsedAt: at, updatedAt: stamp() }
        cache.set(id, next)
        void tx.objectStore('exercises').put(next)
        noteExercise(tx.objectStore('outbox'), id)
      }
      const saved = track(tx.done)
      remember(workout.date, workout)
      return saved
    },

    remove(date, changedAt) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['workouts', 'topSets', 'outbox'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
          void tx.objectStore('workouts').delete(date)
          noteWorkout(tx.objectStore('outbox'), date, changedAt)
          for (const key of await tops.index('date').getAllKeys(date)) void tops.delete(key)
          await tx.done
        })(),
      )
    },

    async lastBefore(exerciseId, date) {
      const tx = db.transaction(['topSets', 'workouts'])
      const cursor = await tx.objectStore('topSets').openCursor(upTo(exerciseId, date), 'prev')
      if (!cursor) return null
      const w = await tx.objectStore('workouts').get(cursor.value.date)
      const item = w?.items.find((i) => i.exerciseId === exerciseId)
      return w && item?.sets.length ? { date: w.date, sets: item.sets } : null
    },

    async bestBefore(exerciseId, date) {
      const tops = await db.getAll('topSets', upTo(exerciseId, date))
      return tops.length ? Math.max(...tops.map((t) => t.kg)) : null
    },

    async latestTop(ids) {
      const store = db.transaction('topSets').store
      const found = await Promise.all(ids.map((id) => store.openCursor(all(id), 'prev')))
      const out = new Map<string, TopSet>()
      for (const c of found) if (c) out.set(c.value.exerciseId, c.value)
      return out
    },

    topSet: (exerciseId, date) => db.get('topSets', [exerciseId, date]),

    topSetsSince: (date) => db.getAllFromIndex('topSets', 'date', IDBKeyRange.lowerBound(date)),

    createExercise(text, now) {
      const name = cleanName(text)
      const found = byName(name)
      if (found) return found.deleted ? putExercise(undeleted(found)) : found
      return putExercise({ id: newId(now), name, types: [], area: null, step: 2.5, lastUsedAt: null })
    },

    renameExercise(id, text) {
      const ex = cache.get(id)!
      const name = cleanName(text)
      const clash = byName(name)
      if (!name || name === ex.name || (clash && clash.id !== id)) return ex
      return putExercise({ ...ex, name })
    },

    named: (name) => byName(cleanName(name)),

    updateExercise: (id, patch) => putExercise({ ...cache.get(id)!, ...patch }),

    deleteExercise(id) {
      const ex = cache.get(id)
      if (ex && !ex.deleted) putExercise({ ...ex, deleted: true })
    },

    restoreExercise(id) {
      const ex = cache.get(id)
      if (ex?.deleted) putExercise(undeleted(ex))
    },

    combineExercises(from, into) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['workouts', 'topSets', 'exercises', 'outbox'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
          const outbox = tx.objectStore('outbox')
          const dates = (await tops.getAllKeys(all(from))).map(([, date]) => date)
          for (const date of dates) {
            const w = await tx.objectStore('workouts').get(date)
            if (!w) continue
            const moving = w.items.find((i) => i.exerciseId === from)!
            const kept = w.items.find((i) => i.exerciseId === into)
            let items: WorkoutItem[]
            if (kept) {
              const sets = [...kept.sets, ...moving.sets].sort((a, b) => a.at - b.at)
              items = w.items.filter((i) => i !== moving).map((i) => (i === kept ? { exerciseId: into, sets } : i))
            } else items = w.items.map((i) => (i === moving ? { exerciseId: into, sets: i.sets } : i))
            const next = { ...w, items, updatedAt: stamp() }
            void tx.objectStore('workouts').put(next)
            noteWorkout(outbox, date)
            void tops.delete([from, date])
            putTops({ put: (t) => (t.exerciseId === into ? tops.put(t) : undefined) }, next)
          }
          const a = cache.get(from)!
          const b = cache.get(into)!
          const merged = undeleted({
            ...b,
            types: [...new Set([...a.types, ...b.types])],
            lastUsedAt: a.lastUsedAt === null ? b.lastUsedAt : Math.max(a.lastUsedAt, b.lastUsedAt ?? 0),
            updatedAt: stamp(),
          })
          const gone: Exercise = { ...a, deleted: true, updatedAt: stamp() }
          cache.set(into, merged)
          cache.set(from, gone)
          void tx.objectStore('exercises').put(merged)
          void tx.objectStore('exercises').put(gone)
          noteExercise(outbox, into)
          noteExercise(outbox, from)
          await tx.done
          return dates
        })(),
      )
    },

    async sessionsOf(exerciseId, before, limit) {
      const tx = db.transaction(['topSets', 'workouts'])
      const range = before === null ? all(exerciseId) : upTo(exerciseId, before)
      const dates: DateKey[] = []
      for (let c = await tx.objectStore('topSets').openKeyCursor(range, 'prev'); c && dates.length < limit; c = await c.continue()) dates.push(c.key[1])
      const out: { date: DateKey; sets: SetEntry[] }[] = []
      for (const date of dates) {
        const sets = (await tx.objectStore('workouts').get(date))?.items.find((i) => i.exerciseId === exerciseId)?.sets
        if (sets?.length) out.push({ date, sets })
      }
      return out
    },

    async bestOf(exerciseId) {
      let best: TopSet | null = null
      for (const t of await db.getAll('topSets', all(exerciseId))) {
        if (!best || t.kg > best.kg || (t.kg === best.kg && (t.reps > best.reps || (t.reps === best.reps && t.date > best.date)))) best = t
      }
      return best
    },

    importWorkouts(workouts, exercises) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['exercises', 'workouts', 'topSets', 'outbox'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
          const outbox = tx.objectStore('outbox')
          for (const made of exercises) {
            const e = { ...made, updatedAt: stamp() }
            cache.set(e.id, e)
            void tx.objectStore('exercises').put(e)
            noteExercise(outbox, e.id)
          }
          for (const w of workouts) {
            for (const key of await tops.index('date').getAllKeys(w.date)) void tops.delete(key)
            void tx.objectStore('workouts').put(w)
            noteWorkout(outbox, w.date)
            putTops(tops, w)
          }
          await tx.done
        })(),
      )
    },

    clearAll() {
      writes++
      const tx = db.transaction(['exercises', 'workouts', 'topSets', 'outbox', 'meta'], 'readwrite', STRICT)
      for (const name of ['exercises', 'workouts', 'topSets', 'outbox', 'meta'] as const) void tx.objectStore(name).clear()
      const seeds = SEED_EXERCISES.map((e) => ({ ...e, types: [] }))
      for (const e of seeds) void tx.objectStore('exercises').put(e)
      cache.clear()
      for (const e of seeds) cache.set(e.id, e)
      return track(tx.done)
    },

    mergeIn(merge, cursors, before, hold) {
      writes++
      return track(
        (async () => {
          const names = ['exercises', 'workouts', 'topSets', 'outbox', 'meta'] as const
          const tx = db.transaction([...names], 'readwrite', STRICT)
          const meta = tx.objectStore('meta')
          const local = { exercises: await tx.objectStore('exercises').getAll(), workouts: await tx.objectStore('workouts').getAll() }
          const result = merge(local)
          // Built-in exercises have the same id everywhere: one the merge left out comes back as shipped.
          const exercises = new Map(result.exercises.map((e) => [e.id, e]))
          for (const e of SEED_EXERCISES) if (!exercises.has(e.id)) exercises.set(e.id, { ...e, types: [] })

          const open = hold === null ? undefined : local.workouts.find((w) => w.date === hold)
          const openWaiting = hold === null ? undefined : await tx.objectStore('outbox').get(`workout:${hold}`)
          const unfinished = (await meta.get('merging')) === true
          const keys = await meta.getAllKeys()
          for (const name of ['exercises', 'workouts', 'topSets', 'outbox'] as const) void tx.objectStore(name).clear()
          for (const k of keys) if (k.startsWith(HELD) || k.startsWith('cursor:')) void meta.delete(k)

          for (const e of exercises.values()) void tx.objectStore('exercises').put(e)
          const tops = tx.objectStore('topSets')
          for (const w of result.workouts) {
            if (w.date === hold) continue
            void tx.objectStore('workouts').put(w)
            putTops(tops, w)
          }
          for (const e of result.outbox) if (e.key !== `workout:${hold}`) void tx.objectStore('outbox').put(e)
          if (hold !== null) {
            // The open workout stays as it is on screen; the merge's version waits for it to close.
            if (open) {
              void tx.objectStore('workouts').put(open)
              putTops(tops, open)
            }
            if (openWaiting) void tx.objectStore('outbox').put(openWaiting)
            const theirs = result.workouts.find((w) => w.date === hold)
            if (theirs && !sameWorkout(theirs, open ?? null)) void meta.put({ date: hold, workout: theirs, at: theirs.updatedAt } satisfies RemoteWorkout, HELD + hold)
          }
          if (cursors.workouts) void meta.put(cursors.workouts, 'cursor:workouts')
          if (cursors.exercises) void meta.put(cursors.exercises, 'cursor:exercises')
          if (!unfinished) void meta.put(before, 'beforeMerge')
          void meta.put(true, 'merging')
          await tx.done
          cache.clear()
          for (const e of exercises.values()) cache.set(e.id, e)
        })(),
      )
    },

    finishMerge: () => track(db.delete('meta', 'merging')),

    async beforeMerge() {
      const b = await db.get('meta', 'beforeMerge')
      return typeof b === 'string' ? b : null
    },

    forgetSync() {
      return track(
        (async () => {
          const tx = db.transaction(['outbox', 'meta'], 'readwrite', STRICT)
          void tx.objectStore('outbox').clear()
          for (const k of await tx.objectStore('meta').getAllKeys()) if (k.startsWith(HELD) || k.startsWith('cursor:') || k === 'merging') void tx.objectStore('meta').delete(k)
          await tx.done
        })(),
      )
    },

    async allCounts() {
      const out: SetCounts = {}
      for (const w of await db.getAll('workouts')) {
        const c = countsOf(w)
        if (c[1] > 0) out[w.date] = c
      }
      return out
    },

    allWorkouts: () => db.getAll('workouts'),

    writes: () => writes,
    onNote(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },

    replaceAll(exercises, workouts) {
      writes++
      cache.clear()
      for (const e of exercises) cache.set(e.id, e)
      return track(
        (async () => {
          const tx = db.transaction(['exercises', 'workouts', 'topSets', 'outbox'], 'readwrite', STRICT)
          const ex = tx.objectStore('exercises')
          const wo = tx.objectStore('workouts')
          const tops = tx.objectStore('topSets')
          const outbox = tx.objectStore('outbox')
          // Days the backup doesn't have are removed online too.
          const keep = new Set(workouts.map((w) => w.date))
          for (const date of await wo.getAllKeys()) if (!keep.has(date)) noteWorkout(outbox, date)
          // A change waiting for an exercise the backup doesn't have could never be sent.
          const kept = new Set(exercises.map((e) => `exercise:${e.id}`))
          for (const key of await outbox.getAllKeys()) if (key.startsWith('exercise:') && !kept.has(key)) void outbox.delete(key)
          void ex.clear()
          void wo.clear()
          void tops.clear()
          for (const e of exercises) {
            void ex.put(e)
            noteExercise(outbox, e.id)
          }
          for (const w of workouts) {
            void wo.put(w)
            noteWorkout(outbox, w.date)
            putTops(tops, w)
          }
          await tx.done
        })(),
      )
    },

    async pending() {
      const tx = db.transaction(['outbox', 'workouts', 'exercises'])
      const out: Waiting[] = []
      for (const e of await tx.objectStore('outbox').getAll()) {
        const [kind, id] = [e.key.slice(0, e.key.indexOf(':')), e.key.slice(e.key.indexOf(':') + 1)]
        const record = kind === 'workout' ? await tx.objectStore('workouts').get(id) : await tx.objectStore('exercises').get(id)
        out.push({ ...e, record })
      }
      return out
    },

    waitingCount: () => db.count('outbox'),

    async cursor(table) {
      const c = await db.get('meta', `cursor:${table}`)
      return typeof c === 'string' ? c : null
    },

    applyRemoteWorkouts(rows, cursor, hold) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['workouts', 'topSets', 'outbox', 'meta'], 'readwrite', STRICT)
          const changed: DateKey[] = []
          for (const r of rows) {
            if (r.date === hold) {
              const held = (await tx.objectStore('meta').get(HELD + r.date)) as RemoteWorkout | undefined
              if (!held || held.at <= r.at) void tx.objectStore('meta').put(r, HELD + r.date)
              continue
            }
            if (await applyWorkout(tx, r)) changed.push(r.date)
          }
          void tx.objectStore('meta').put(cursor, `cursor:workouts`)
          await tx.done
          return changed
        })(),
      )
    },

    releaseHeld(date) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['workouts', 'topSets', 'outbox', 'meta'], 'readwrite', STRICT)
          const meta = tx.objectStore('meta')
          const all = date === null ? await meta.getAllKeys() : [HELD + date, HAD + date]
          const changed: DateKey[] = []
          for (const key of all.filter((k) => k.startsWith(HELD))) {
            const held = (await meta.get(key)) as RemoteWorkout | undefined
            if (!held) continue
            void meta.delete(key)
            if (await releaseOne(tx, held)) changed.push(held.date)
          }
          // The workout is closed: what it had no longer matters.
          for (const key of all.filter((k) => k.startsWith(HAD))) void meta.delete(key)
          await tx.done
          return changed
        })(),
      )
    },

    applyRemoteExercises(rows, cursor) {
      return track(
        (async () => {
          const tx = db.transaction(['exercises', 'outbox', 'meta'], 'readwrite', STRICT)
          const outbox = tx.objectStore('outbox')
          const changed: string[] = []
          for (const e of rows) {
            const key = `exercise:${e.id}`
            const local = cache.get(e.id)
            if (await outbox.get(key)) {
              if ((local?.updatedAt ?? 0) > (e.updatedAt ?? 0)) continue
              void outbox.delete(key)
            }
            if (sameExercise(local, e)) continue
            cache.set(e.id, e)
            void tx.objectStore('exercises').put(e)
            changed.push(e.id)
          }
          void tx.objectStore('meta').put(cursor, `cursor:exercises`)
          await tx.done
          return changed
        })(),
      )
    },

    settle(sent) {
      return track(
        (async () => {
          const tx = db.transaction('outbox', 'readwrite', STRICT)
          for (const s of sent) if ((await tx.store.get(s.key))?.at === s.at) void tx.store.delete(s.key)
          await tx.done
        })(),
      )
    },

    flushed: async () => {
      await Promise.allSettled([...pending])
    },
    close: () => db.close(),
  }
  return store
}
