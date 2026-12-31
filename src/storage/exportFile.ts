import { isIOS, thisDevice } from '../app/install'
import { DB_NAME } from './db'
import { loadDayStore } from './days'
import { repository } from './repository'
import type { DateKey, DayStore, Exercise, Workout } from './types'

// The export file (PRD F11), with no help from code loaded later: it reads IndexedDB
// directly, without `idb` or the workout store. That keeps it in the first load, so the
// crash screen can export even when the screen that crashed, or another file, failed.

export const BACKUP_VERSION = 1

export interface BackupParts {
  exercises: Exercise[]
  workouts: Workout[]
}

export const backupName = (today: DateKey) => `rok-backup-${today}.json`

export function backupText(store: DayStore, parts: BackupParts, now: number): string {
  // Online backup notes belong to this phone, not to the file.
  const { sync: _, ...days } = store
  return JSON.stringify({ app: 'rok', backup: BACKUP_VERSION, exportedAt: now, days, ...parts })
}

const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

/** Every exercise and workout. A phone with no database yet has none, and still has none after. */
export async function readParts(): Promise<BackupParts> {
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME)
    // No database yet: don't make an empty one, or the app couldn't set its own up later.
    r.onupgradeneeded = () => r.transaction?.abort()
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => (r.error?.name === 'AbortError' ? resolve(null) : reject(r.error))
  })
  if (!db) return { exercises: [], workouts: [] }
  try {
    const tx = db.transaction(['exercises', 'workouts'])
    const [exercises, workouts] = await Promise.all([request(tx.objectStore('exercises').getAll()), request(tx.objectStore('workouts').getAll())])
    return { exercises, workouts }
  } finally {
    db.close()
  }
}

/**
 * Everything on the phone as an export file. Days come from the app's memory (with edits
 * not yet saved), or straight from storage if that fails. Start it before the tap: an
 * iPhone only opens the Share sheet straight from one.
 */
export async function exportNow(): Promise<string> {
  let days: DayStore
  try {
    const repo = repository()
    repo.flush()
    days = repo.getDays()
  } catch {
    days = loadDayStore(localStorage)
  }
  return backupText(days, await readParts(), Date.now())
}

/** Shares the file on an iPhone (the only way to save one there), otherwise downloads it. */
export async function saveFile(text: string, name: string): Promise<void> {
  const file = new File([text], name, { type: 'application/json' })
  if (isIOS(thisDevice()) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
