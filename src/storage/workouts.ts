import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { countsOf, topSetOf, type Last } from '../workout/prefill'
import { cleanName } from '../workout/suggest'
import { DB_NAME } from './db'
import { SEED_EXERCISES } from './seedExercises'
import type { DateKey, Exercise, SetCounts, SetEntry, TopSet, Workout, WorkoutItem } from './types'

// Workouts and exercises live in IndexedDB: years of sets are too much to rewrite in
// localStorage on every tap. Each save is one transaction, started inside the tap, so a
// set is on its way to disk the moment it's logged. Only the repository uses this file.

interface RokDB extends DBSchema {
  exercises: { key: string; value: Exercise }
  workouts: { key: DateKey; value: Workout }
  topSets: { key: [string, DateKey]; value: TopSet; indexes: { date: DateKey } }
}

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
  /** Deletes a day's workout and its top sets. */
  remove(date: DateKey): Promise<void>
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
  const db: IDBPDatabase<RokDB> = await openDB<RokDB>(name, 1, {
    upgrade(db, _old, _new, tx) {
      db.createObjectStore('exercises', { keyPath: 'id' })
      db.createObjectStore('workouts', { keyPath: 'date' })
      db.createObjectStore('topSets', { keyPath: ['exerciseId', 'date'] }).createIndex('date', 'date')
      for (const e of SEED_EXERCISES) void tx.objectStore('exercises').put({ ...e, types: [] })
    },
    blocking() {
      // A newer version is waiting in another tab: step aside rather than block it.
      db.close()
    },
  })

  const cache = new Map((await db.getAll('exercises')).map((e) => [e.id, e]))
  const pending = new Set<Promise<unknown>>()
  let writes = 0
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.add(p)
    const done = () => pending.delete(p)
    p.then(done, done)
    return p
  }
  const putExercise = (e: Exercise) => {
    cache.set(e.id, e)
    void track(db.put('exercises', e, undefined))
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

  const store: WorkoutStore = {
    exercises: () => [...cache.values()],
    exercise: (id) => cache.get(id),

    load: async (date) => (await db.get('workouts', date)) ?? null,

    save(workout, plateId, changed) {
      writes++
      const tx = db.transaction(['workouts', 'topSets', 'exercises'], 'readwrite', STRICT)
      void tx.objectStore('workouts').put(workout)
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
        const next = { ...ex, types, lastUsedAt: at }
        cache.set(id, next)
        void tx.objectStore('exercises').put(next)
      }
      return track(tx.done)
    },

    remove(date) {
      writes++
      return track(
        (async () => {
          const tx = db.transaction(['workouts', 'topSets'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
          void tx.objectStore('workouts').delete(date)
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
          const tx = db.transaction(['workouts', 'topSets', 'exercises'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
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
            const next = { ...w, items }
            void tx.objectStore('workouts').put(next)
            void tops.delete([from, date])
            putTops({ put: (t) => (t.exerciseId === into ? tops.put(t) : undefined) }, next)
          }
          const a = cache.get(from)!
          const b = cache.get(into)!
          const merged = undeleted({
            ...b,
            types: [...new Set([...a.types, ...b.types])],
            lastUsedAt: a.lastUsedAt === null ? b.lastUsedAt : Math.max(a.lastUsedAt, b.lastUsedAt ?? 0),
          })
          const gone: Exercise = { ...a, deleted: true }
          cache.set(into, merged)
          cache.set(from, gone)
          void tx.objectStore('exercises').put(merged)
          void tx.objectStore('exercises').put(gone)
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
          const tx = db.transaction(['exercises', 'workouts', 'topSets'], 'readwrite', STRICT)
          const tops = tx.objectStore('topSets')
          for (const e of exercises) {
            cache.set(e.id, e)
            void tx.objectStore('exercises').put(e)
          }
          for (const w of workouts) {
            for (const key of await tops.index('date').getAllKeys(w.date)) void tops.delete(key)
            void tx.objectStore('workouts').put(w)
            putTops(tops, w)
          }
          await tx.done
        })(),
      )
    },

    clearAll() {
      return store.replaceAll(
        SEED_EXERCISES.map((e) => ({ ...e, types: [] })),
        [],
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

    replaceAll(exercises, workouts) {
      writes++
      const tx = db.transaction(['exercises', 'workouts', 'topSets'], 'readwrite', STRICT)
      const ex = tx.objectStore('exercises')
      const wo = tx.objectStore('workouts')
      const tops = tx.objectStore('topSets')
      void ex.clear()
      void wo.clear()
      void tops.clear()
      for (const e of exercises) void ex.put(e)
      for (const w of workouts) {
        void wo.put(w)
        putTops(tops, w)
      }
      cache.clear()
      for (const e of exercises) cache.set(e.id, e)
      return track(tx.done)
    },

    flushed: async () => {
      await Promise.allSettled([...pending])
    },
    close: () => db.close(),
  }
  return store
}
