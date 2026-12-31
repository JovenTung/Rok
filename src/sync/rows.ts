import { toPlates } from '../storage/migrate'
import type { DateKey, DayLog, Exercise, SessionType, Workout, WorkoutItem } from '../storage/types'
import { isDateKey, isRecord, toExercise, toItems } from '../storage/validate'

// The edge between the phone and the online copy. On the phone a change time is a number
// of milliseconds; online it's a timestamptz. Rows that come back are checked as strictly
// as a backup file, so a bad row is skipped instead of breaking the app.

export interface DayRow {
  date: DateKey
  gym: string | null
  boulder: boolean
  source: 'manual' | 'strong'
  updated_at: string
}
export interface WorkoutRow {
  date: DateKey
  items: WorkoutItem[]
  updated_at: string
}
export type ExerciseData = Pick<Exercise, 'name' | 'types' | 'area' | 'step' | 'lastUsedAt'>
export interface ExerciseRow {
  id: string
  data: ExerciseData
  deleted: boolean
  updated_at: string
}
export interface PlatesRow {
  types: SessionType[]
  updated_at: string
}

/** An instant, not a calendar day, so UTC is right here. A broken time goes as the oldest one, so anything newer wins. */
export const serverTime = (ms: number): string => new Date(Number.isFinite(ms) ? ms : 0).toISOString()

/** Postgres gives microseconds; some Safari versions only read milliseconds. */
export function phoneTime(s: unknown): number {
  if (typeof s !== 'string') return NaN
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:(Z)|([+-]\d{2}):?(\d{2})?)$/.exec(s.trim().replace(' ', 'T'))
  if (!m) return NaN
  const ms = ((m[2] ?? '') + '000').slice(0, 3)
  return Date.parse(`${m[1]}.${ms}${m[3] ?? `${m[4]}:${m[5] ?? '00'}`}`)
}

/** Microseconds since 1970, for comparing the server's synced_at values exactly. NaN if unreadable. */
export function micros(s: unknown): number {
  if (typeof s !== 'string') return NaN
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:(Z)|([+-]\d{2}):?(\d{2})?)$/.exec(s.trim().replace(' ', 'T'))
  if (!m) return NaN
  const frac = ((m[2] ?? '') + '000000').slice(0, 6)
  return Date.parse(`${m[1]}${m[3] ?? `${m[4]}:${m[5] ?? '00'}`}`) * 1000 + Number(frac)
}

/** Where a receive starts: a minute before the last row received, so a slow write that committed late isn't missed. */
export function minusOneMinute(cursor: string | null): string | null {
  if (cursor === null) return null
  const at = phoneTime(cursor)
  return Number.isNaN(at) ? null : serverTime(at - 60_000)
}

export function dayRow(date: DateKey, day: DayLog | undefined, clearedAt: number): DayRow {
  if (!day) return { date, gym: null, boulder: false, source: 'manual', updated_at: serverTime(clearedAt) }
  // Only what the table accepts (see the SQL), whatever a backup file held.
  const gym = typeof day.gym === 'string' && day.gym.length <= 64 ? day.gym : null
  return { date, gym, boulder: day.boulder === true, source: day.source === 'strong' ? 'strong' : 'manual', updated_at: serverTime(day.updatedAt) }
}

/** A day from the online copy; `day` is null when it was cleared. */
export function dayFrom(row: unknown): { date: DateKey; day: DayLog | null; at: number } | null {
  if (!isRecord(row) || !isDateKey(row.date) || (row.gym !== null && typeof row.gym !== 'string')) return null
  const at = phoneTime(row.updated_at)
  if (Number.isNaN(at)) return null
  const gym = row.gym || null
  const boulder = row.boulder === true
  if (!gym && !boulder) return { date: row.date, day: null, at }
  return { date: row.date, day: { gym, boulder, source: row.source === 'strong' ? 'strong' : 'manual', updatedAt: at }, at }
}

export function workoutRow(date: DateKey, w: Workout | undefined, removedAt: number): WorkoutRow {
  if (!w) return { date, items: [], updated_at: serverTime(removedAt) }
  return { date, items: w.items, updated_at: serverTime(w.updatedAt) }
}

/** A workout from the online copy; `workout` is null when it was removed. Sets of exercises not seen yet are kept. */
export function workoutFrom(row: unknown): { date: DateKey; workout: Workout | null; at: number } | null {
  if (!isRecord(row) || !isDateKey(row.date)) return null
  const at = phoneTime(row.updated_at)
  const items = toItems(row.items, (id) => id.length <= 64)
  if (Number.isNaN(at) || !items) return null
  return { date: row.date, workout: items.length ? { date: row.date, items, updatedAt: at } : null, at }
}

export function exerciseRow(e: Exercise): ExerciseRow {
  const { name, types, area, step, lastUsedAt } = e
  return { id: e.id, data: { name, types, area, step, lastUsedAt }, deleted: e.deleted === true, updated_at: serverTime(e.updatedAt ?? 0) }
}

export function exerciseFrom(row: unknown): Exercise | null {
  if (!isRecord(row) || typeof row.id !== 'string' || row.id.length > 64 || !isRecord(row.data)) return null
  const updatedAt = phoneTime(row.updated_at)
  if (Number.isNaN(updatedAt)) return null
  return toExercise({ ...row.data, id: row.id, deleted: row.deleted === true, updatedAt })
}

export function platesRow(types: SessionType[], at: number): PlatesRow {
  return { types, updated_at: serverTime(at) }
}

export function platesFrom(row: unknown): { types: SessionType[]; at: number } | null {
  if (!isRecord(row) || !Array.isArray(row.types)) return null
  const at = phoneTime(row.updated_at)
  return Number.isNaN(at) ? null : { types: toPlates(row.types), at }
}
