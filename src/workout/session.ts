import { repository } from '../storage/repository'
import type { DateKey, TopSet, Workout } from '../storage/types'
import type { WorkoutStore } from '../storage/workouts'
import { startingFrom, type Last } from './prefill'

// Gets a day's workout ready before it's opened (PRD §5: opening takes no spinner).
// A prepared day is kept until its day, or any workout count, changes.

export interface Prepared {
  date: DateKey
  plateId: string | null
  /** The saved workout, or the exercises from the last one on this plate, with no sets. */
  workout: Workout
  saved: boolean
  last: Map<string, Last | null>
  best: Map<string, number | null>
  /** The latest top set of every exercise, for the Add exercise sheet. */
  tops: Map<string, TopSet>
}

interface Entry {
  promise: Promise<Prepared>
  value: Prepared | null
  day: unknown
  counts: unknown
}

const entries = new Map<DateKey, Entry>()
let store: WorkoutStore | null = null

/** The open store. Only valid once something has been prepared. */
export function workoutStore(): WorkoutStore {
  return store!
}

function fresh(date: DateKey, e: Entry | undefined): e is Entry {
  const repo = repository()
  return !!e && e.day === repo.getDays().days[date] && (e.value === null || e.counts === repo.getSetCounts())
}

/** Last and best for these exercises, before `date`. */
export async function history(ids: readonly string[], date: DateKey) {
  const s = workoutStore()
  const [lasts, bests] = await Promise.all([
    Promise.all(ids.map((id) => s.lastBefore(id, date))),
    Promise.all(ids.map((id) => s.bestBefore(id, date))),
  ])
  return { last: new Map(ids.map((id, i) => [id, lasts[i]])), best: new Map(ids.map((id, i) => [id, bests[i]])) }
}

async function build(date: DateKey): Promise<Prepared> {
  const repo = repository()
  store = await repo.workouts()
  const plateId = repo.getDays().days[date]?.gym ?? null
  let workout = await repo.loadWorkout(date)
  const saved = !!workout
  if (!workout) {
    workout = { date, items: [], updatedAt: 0 }
    const from = plateId ? startingFrom(repo.getDays().days, repo.getSetCounts(), date, plateId) : []
    for (const k of from.slice(0, 5)) {
      const src = await store.load(k)
      const items = (src?.items ?? []).filter((i) => i.sets.length && store!.exercise(i.exerciseId))
      if (items.length) {
        workout = { date, items: items.map((i) => ({ exerciseId: i.exerciseId, sets: [] })), updatedAt: 0 }
        break
      }
    }
  }
  const ids = workout.items.map((i) => i.exerciseId)
  const [{ last, best }, tops] = await Promise.all([history(ids, date), store.latestTop(store.exercises().map((e) => e.id))])
  return { date, plateId, workout, saved, last, best, tops }
}

/** Starts getting a day ready, or returns the work already under way. */
export function prepare(date: DateKey): Promise<Prepared> {
  const old = entries.get(date)
  if (fresh(date, old)) return old.promise
  const repo = repository()
  const entry: Entry = { promise: build(date), value: null, day: repo.getDays().days[date], counts: null }
  entry.promise.then(
    (p) => {
      entry.value = p
      entry.counts = repo.getSetCounts()
    },
    () => entries.delete(date),
  )
  entries.set(date, entry)
  return entry.promise
}

/** The day, if it's ready now. */
export function preparedNow(date: DateKey): Prepared | null {
  const e = entries.get(date)
  return fresh(date, e) ? e.value : null
}

/** Forgets every prepared day (a workout changed, so "last" and "best" may have too). */
export function forget(): void {
  entries.clear()
}
