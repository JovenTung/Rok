import { countsOf, plural } from '../workout/counts'
import { MAX_EXERCISE_NAME } from '../workout/suggest'
import { toV2 } from './migrate'
import { AREAS } from './plates'
import type { Repository } from './repository'
import { SEED_EXERCISES } from './seedExercises'
import type { Area, DateKey, DayStore, Exercise, SetCounts, SetEntry, Workout, WorkoutItem } from './types'

// Backup (PRD F11): everything in one JSON file, and back. Loaded only when Export or
// Import is tapped. Restoring replaces everything on the phone.

export const BACKUP_VERSION = 1

export interface Backup {
  app: 'rok'
  backup: typeof BACKUP_VERSION
  exportedAt: number
  /** The day store as the app keeps it: plates (archived ones too), days and settings. */
  days: DayStore
  exercises: Exercise[]
  workouts: Workout[]
}

/** A checked backup, ready to restore. A bare day store has no exercises or workouts. */
export interface Restore {
  days: DayStore
  exercises: Exercise[] | null
  workouts: Workout[] | null
}

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const DATE = /^\d{4}-\d{2}-\d{2}$/

export const backupName = (today: DateKey) => `rok-backup-${today}.json`

/** The IndexedDB part of a backup. Read ahead, so Export can share the file inside the tap (iPhone needs that). */
export interface BackupParts {
  exercises: Exercise[]
  workouts: Workout[]
}

export async function loadBackupParts(repo: Repository): Promise<BackupParts> {
  const store = await repo.workouts()
  return { exercises: store.exercises(), workouts: await store.allWorkouts() }
}

export function backupText(days: DayStore, parts: BackupParts, now: number): string {
  const backup: Backup = { app: 'rok', backup: BACKUP_VERSION, exportedAt: now, days, ...parts }
  return JSON.stringify(backup)
}

export async function exportBackup(repo: Repository, now: number): Promise<string> {
  return backupText(repo.getDays(), await loadBackupParts(repo), now)
}

function exercise(x: unknown): Exercise | null {
  if (!isRecord(x) || typeof x.id !== 'string' || !x.id || typeof x.name !== 'string' || !x.name.trim()) return null
  return {
    id: x.id,
    name: x.name.trim().slice(0, MAX_EXERCISE_NAME),
    types: Array.isArray(x.types) ? x.types.filter((t): t is string => typeof t === 'string') : [],
    area: AREAS.includes(x.area as Area) ? (x.area as Area) : null,
    step: isNumber(x.step) && x.step > 0 ? x.step : 2.5,
    lastUsedAt: isNumber(x.lastUsedAt) ? x.lastUsedAt : null,
  }
}

function set(x: unknown): SetEntry | null {
  if (!isRecord(x) || typeof x.id !== 'string' || !isNumber(x.kg) || x.kg < 0 || !Number.isInteger(x.reps) || (x.reps as number) < 1) return null
  return { id: x.id, kg: x.kg, reps: x.reps as number, at: isNumber(x.at) ? x.at : 0 }
}

function workout(x: unknown, known: (id: string) => boolean): Workout | null {
  if (!isRecord(x) || typeof x.date !== 'string' || !DATE.test(x.date) || !Array.isArray(x.items)) return null
  const items: WorkoutItem[] = []
  for (const i of x.items) {
    if (!isRecord(i) || typeof i.exerciseId !== 'string' || !known(i.exerciseId) || items.some((o) => o.exerciseId === i.exerciseId)) continue
    const sets = (Array.isArray(i.sets) ? i.sets : []).map(set).filter((s): s is SetEntry => s !== null)
    items.push({ exerciseId: i.exerciseId, sets })
  }
  if (!items.some((i) => i.sets.length)) return null
  return { date: x.date, items, updatedAt: isNumber(x.updatedAt) ? x.updatedAt : 0 }
}

/** Reads a backup file, or a bare day store, checking every entry. Null if it isn't Rok's. */
export function parseBackup(text: string): Restore | null {
  let x: unknown
  try {
    x = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(x)) return null
  if (x.app === undefined && 'version' in x) {
    const days = toV2(x)
    return days && { days, exercises: null, workouts: null }
  }
  if (x.app !== 'rok' || !isNumber(x.backup) || x.backup > BACKUP_VERSION) return null
  const days = toV2(x.days)
  if (!days) return null

  const exercises: Exercise[] = []
  for (const e of Array.isArray(x.exercises) ? x.exercises : []) {
    const ok = exercise(e)
    if (ok && !exercises.some((o) => o.id === ok.id)) exercises.push(ok)
  }
  // A set for a built-in exercise the file left out brings that exercise back.
  const known = (id: string) => {
    if (exercises.some((e) => e.id === id)) return true
    const seed = SEED_EXERCISES.find((e) => e.id === id)
    if (seed) exercises.push({ ...seed, types: [] })
    return !!seed
  }
  const workouts: Workout[] = []
  for (const w of Array.isArray(x.workouts) ? x.workouts : []) {
    const ok = workout(w, known)
    if (ok && !workouts.some((o) => o.date === ok.date)) workouts.push(ok)
  }
  return { days, exercises, workouts }
}

/** "120 gym days and 80 workouts", for the question before restoring. */
export function backupSummary(r: Restore): string {
  const gymDays = Object.values(r.days.days).filter((d) => d.gym).length
  const days = plural(gymDays, 'gym day')
  return r.workouts ? `${days} and ${plural(r.workouts.length, 'workout')}` : days
}

/** Replaces everything on the phone with the backup, saving each part straight away. */
export async function restoreBackup(repo: Repository, r: Restore): Promise<void> {
  if (r.exercises && r.workouts) {
    await (await repo.workouts()).replaceAll(r.exercises, r.workouts)
    const counts: SetCounts = {}
    for (const w of r.workouts) {
      const c = countsOf(w)
      if (c[1]) counts[w.date] = c
    }
    repo.replaceCounts(counts)
  }
  repo.replaceDays(r.days)
}
