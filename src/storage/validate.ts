import { MAX_EXERCISE_NAME } from '../workout/suggest'
import { AREAS } from './plates'
import type { Area, Exercise, SetEntry, WorkoutItem } from './types'

// Checks for data that comes from outside this phone's own storage: a backup file or the
// online copy. Each returns a clean value, or null when the input can't be used.

export const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
export const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
export const isDateKey = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)

export function toExercise(x: unknown): Exercise | null {
  if (!isRecord(x) || typeof x.id !== 'string' || !x.id || typeof x.name !== 'string' || !x.name.trim()) return null
  return {
    id: x.id,
    name: x.name.trim().slice(0, MAX_EXERCISE_NAME),
    types: Array.isArray(x.types) ? x.types.filter((t): t is string => typeof t === 'string') : [],
    area: AREAS.includes(x.area as Area) ? (x.area as Area) : null,
    step: isNumber(x.step) && x.step > 0 ? x.step : 2.5,
    lastUsedAt: isNumber(x.lastUsedAt) ? x.lastUsedAt : null,
    ...(x.deleted === true ? { deleted: true as const } : {}),
    ...(isNumber(x.updatedAt) ? { updatedAt: x.updatedAt } : {}),
  }
}

export function toSet(x: unknown): SetEntry | null {
  if (!isRecord(x) || typeof x.id !== 'string' || !isNumber(x.kg) || x.kg < 0 || !Number.isInteger(x.reps) || (x.reps as number) < 1) return null
  return { id: x.id, kg: x.kg, reps: x.reps as number, at: isNumber(x.at) ? x.at : 0 }
}

/** A workout's items: one per exercise, each with its usable sets. `known` says which exercise ids to keep. */
export function toItems(raw: unknown, known: (id: string) => boolean): WorkoutItem[] | null {
  if (!Array.isArray(raw)) return null
  const items: WorkoutItem[] = []
  for (const i of raw) {
    if (!isRecord(i) || typeof i.exerciseId !== 'string' || !i.exerciseId || !known(i.exerciseId) || items.some((o) => o.exerciseId === i.exerciseId)) continue
    const sets = (Array.isArray(i.sets) ? i.sets : []).map(toSet).filter((s): s is SetEntry => s !== null)
    items.push({ exerciseId: i.exerciseId, sets })
  }
  return items
}
