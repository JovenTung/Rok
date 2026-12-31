import type { SetEntry, Workout, WorkoutItem } from '../storage/types'
import type { Aim } from './prefill'

// Pure edits to one workout. Each returns a new workout and leaves the old one alone,
// so the screen can show the change at once and the store can save exactly that.

/** Later than the version it changes, even when this phone's clock is behind the one that made it. */
function withItems(w: Workout, items: WorkoutItem[], now: number): Workout {
  return { ...w, items, updatedAt: Math.max(now, w.updatedAt + 1) }
}

function mapItem(w: Workout, exerciseId: string, change: (i: WorkoutItem) => WorkoutItem, now: number): Workout {
  return withItems(
    w,
    w.items.map((i) => (i.exerciseId === exerciseId ? change(i) : i)),
    now,
  )
}

export function addExercise(w: Workout, exerciseId: string, now: number): Workout {
  if (w.items.some((i) => i.exerciseId === exerciseId)) return w
  return withItems(w, [...w.items, { exerciseId, sets: [] }], now)
}

export function logSet(w: Workout, exerciseId: string, aim: Aim, id: string, at: number): Workout {
  return mapItem(w, exerciseId, (i) => ({ ...i, sets: [...i.sets, { id, kg: aim.kg, reps: aim.reps, at }] }), at)
}

export function editSet(w: Workout, exerciseId: string, index: number, aim: Aim, now: number): Workout {
  return mapItem(w, exerciseId, (i) => ({ ...i, sets: i.sets.map((s, j) => (j === index ? { ...s, kg: aim.kg, reps: aim.reps } : s)) }), now)
}

export function deleteSet(w: Workout, exerciseId: string, index: number, now: number): { workout: Workout; removed: SetEntry } {
  const removed = w.items.find((i) => i.exerciseId === exerciseId)!.sets[index]
  return { workout: mapItem(w, exerciseId, (i) => ({ ...i, sets: i.sets.filter((_, j) => j !== index) }), now), removed }
}

export function restoreSet(w: Workout, exerciseId: string, index: number, set: SetEntry, now: number): Workout {
  return mapItem(w, exerciseId, (i) => ({ ...i, sets: [...i.sets.slice(0, index), set, ...i.sets.slice(index)] }), now)
}

export function removeExercise(w: Workout, exerciseId: string, now: number): { workout: Workout; removed: WorkoutItem; index: number } {
  const index = w.items.findIndex((i) => i.exerciseId === exerciseId)
  return { workout: withItems(w, w.items.filter((_, j) => j !== index), now), removed: w.items[index], index }
}

export function restoreItem(w: Workout, index: number, item: WorkoutItem, now: number): Workout {
  if (w.items.some((i) => i.exerciseId === item.exerciseId)) return w
  return withItems(w, [...w.items.slice(0, index), item, ...w.items.slice(index)], now)
}

/** Moves the exercise at `from` so it ends up at `to` (clamped to the list). */
export function moveExercise(w: Workout, from: number, to: number, now: number): Workout {
  const target = Math.max(0, Math.min(w.items.length - 1, to))
  if (target === from) return w
  const items = [...w.items]
  const [item] = items.splice(from, 1)
  items.splice(target, 0, item)
  return withItems(w, items, now)
}

/** Exercises with no sets are not kept when leaving the screen (PRD §2). */
export function pruneEmpty(w: Workout): Workout {
  return w.items.every((i) => i.sets.length) ? w : { ...w, items: w.items.filter((i) => i.sets.length) }
}
