import { countsOf, plural } from '../workout/counts'
import { BACKUP_VERSION } from './exportFile'
import { toV2 } from './migrate'
import type { Repository } from './repository'
import { SEED_EXERCISES } from './seedExercises'
import { stamp } from './stamp'
import type { DayStore, Exercise, SetCounts, Workout } from './types'
import { isDateKey, isNumber, isRecord, toExercise, toItems } from './validate'

// Backup (PRD F11): everything in one JSON file, and back. Loaded only when Export or
// Import is tapped. Restoring replaces everything on the phone.

export { BACKUP_VERSION, backupName, backupText } from './exportFile'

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

function workout(x: unknown, known: (id: string) => boolean): Workout | null {
  if (!isRecord(x) || !isDateKey(x.date)) return null
  const items = toItems(x.items, known)
  if (!items?.some((i) => i.sets.length)) return null
  return { date: x.date, items, updatedAt: isNumber(x.updatedAt) ? x.updatedAt : 0 }
}

function restamped(r: Restore): Restore {
  const days: DayStore['days'] = {}
  for (const [k, d] of Object.entries(r.days.days)) days[k] = { ...d, updatedAt: stamp() }
  return {
    days: { ...r.days, days },
    exercises: r.exercises && r.exercises.map((e) => ({ ...e, updatedAt: stamp() })),
    workouts: r.workouts && r.workouts.map((w) => ({ ...w, updatedAt: stamp() })),
  }
}

/** A file's online backup notes belong to the phone that wrote it. */
function withoutSync(store: DayStore | null): DayStore | null {
  if (!store) return null
  const { sync: _, ...rest } = store
  return rest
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
    const days = withoutSync(toV2(x))
    return days && { days, exercises: null, workouts: null }
  }
  if (x.app !== 'rok' || !isNumber(x.backup) || x.backup > BACKUP_VERSION) return null
  const days = withoutSync(toV2(x.days))
  if (!days) return null

  const exercises: Exercise[] = []
  for (const e of Array.isArray(x.exercises) ? x.exercises : []) {
    const ok = toExercise(e)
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

/**
 * Replaces everything on the phone with the backup, saving each part straight away.
 * On a phone signed in to an account, every restored record counts as changed now, so the
 * backup also replaces what's online. A phone never signed in keeps each record's own
 * time, so its first sign-in keeps whichever version is newer. A phone signed out of its
 * account is no longer linked to it after a restore, so it's like one never signed in:
 * signing in again merges, and nothing online is lost.
 */
export async function restoreBackup(repo: Repository, given: Restore): Promise<void> {
  const sync = repo.getDays().sync
  // (The first sign-in's merge starts the workouts' sync notes again too.)
  if (sync?.owner && !sync.signedIn) repo.updateSync((s) => ({ outbox: {}, ...(s.email ? { email: s.email } : {}), ...(s.platesAt ? { platesAt: s.platesAt } : {}), ...(s.seen ? { seen: s.seen } : {}) }))
  const r = sync?.owner && sync.signedIn ? restamped(given) : given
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
