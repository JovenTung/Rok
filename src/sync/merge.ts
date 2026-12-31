import type { RemoteDay } from '../storage/repository'
import { SEED_EXERCISES } from '../storage/seedExercises'
import { stamp } from '../storage/stamp'
import type { DateKey, DayLog, DayStore, Exercise, SessionType, Workout, WorkoutItem } from '../storage/types'
import type { OutboxEntry, RemoteWorkout } from '../storage/workouts'

// The first sign-in on a phone (PRD Part 6): everything the account has is received first,
// then merged with what's on the phone by these rules, then what the phone adds is sent.
//   - Days, workouts and exercises: whichever has the later change wins.
//   - Two exercises with the same name (ignoring case and spaces) become one, with the
//     account's id; the phone's sets move to it.
//   - Plates: a phone with no logged days takes the account's. Otherwise the later list wins,
//     and a plate a day still uses comes back archived.
// Pure: the caller reads both sides and writes the result.

export interface PhoneData {
  store: DayStore
  exercises: Exercise[]
  workouts: Workout[]
}

export interface AccountData {
  days: RemoteDay[]
  workouts: RemoteWorkout[]
  exercises: Exercise[]
  plates: { types: SessionType[]; at: number } | null
  /** The name saved with the account. */
  name: string | undefined
}

export interface Merged {
  /** Days, plates and settings to write, with an outbox of what the phone sends. */
  store: DayStore
  exercises: Exercise[]
  workouts: Workout[]
  /** Outbox entries for the workouts and exercises the phone sends. */
  outbox: OutboxEntry[]
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
const laterOf = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b))

/** A built-in exercise exactly as Rok ships it: the account has it too, so there's nothing to send. */
function untouchedSeed(e: Exercise): boolean {
  const s = SEED_EXERCISES.find((x) => x.id === e.id)
  return !!s && e.updatedAt === undefined && !e.deleted && e.name === s.name && e.area === s.area && e.step === s.step && !e.types.length && e.lastUsedAt === null
}

const sameExercise = (a: Exercise, b: Exercise) =>
  a.name === b.name && a.area === b.area && a.step === b.step && a.lastUsedAt === b.lastUsedAt && !a.deleted === !b.deleted && a.types.join() === b.types.join()

/** Both sides at once: what the tests check. The app runs the two halves at the moment each is written. */
export function mergeFirstSignIn(phone: PhoneData, account: AccountData): Merged {
  return { ...mergeRecords(phone, account), store: mergeDays(phone.store, account) }
}

/** Exercises and workouts (IndexedDB), with the outbox entries for what the phone sends. */
export function mergeRecords(phone: Pick<PhoneData, 'exercises' | 'workouts'>, account: AccountData): Omit<Merged, 'store'> {
  const outbox: OutboxEntry[] = []

  // Exercises.
  const theirs = new Map(account.exercises.map((e) => [e.id, e]))
  const theirNames = new Map(account.exercises.map((e) => [nameKey(e.name), e]))
  const exercises = new Map(theirs)
  const remap = new Map<string, string>()
  for (const p of phone.exercises) {
    const same = theirs.get(p.id)
    if (same) {
      if ((p.updatedAt ?? 0) > (same.updatedAt ?? 0)) {
        exercises.set(p.id, p)
        outbox.push({ key: `exercise:${p.id}`, at: stamp() })
      }
      continue
    }
    const named = theirNames.get(nameKey(p.name))
    if (!named) {
      exercises.set(p.id, p)
      if (!untouchedSeed(p)) outbox.push({ key: `exercise:${p.id}`, at: stamp() })
      continue
    }
    // Same name, different id: one exercise, under the account's id.
    remap.set(p.id, named.id)
    const later = (p.updatedAt ?? 0) > (named.updatedAt ?? 0) ? p : named
    const one: Exercise = {
      ...later,
      id: named.id,
      types: [...new Set([...named.types, ...p.types])],
      lastUsedAt: laterOf(named.lastUsedAt, p.lastUsedAt),
    }
    if (!(p.deleted && named.deleted)) delete one.deleted
    if (!sameExercise(one, named)) {
      one.updatedAt = stamp()
      outbox.push({ key: `exercise:${named.id}`, at: stamp() })
    } else one.updatedAt = named.updatedAt
    exercises.set(named.id, one)
  }

  // Workouts, with the phone's moved onto the account's exercise ids.
  const moved = (w: Workout): Workout => {
    if (!w.items.some((i) => remap.has(i.exerciseId))) return w
    const items: WorkoutItem[] = []
    for (const i of w.items) {
      const id = remap.get(i.exerciseId) ?? i.exerciseId
      const found = items.find((x) => x.exerciseId === id)
      if (found) found.sets = [...found.sets, ...i.sets].sort((a, b) => a.at - b.at)
      else items.push({ exerciseId: id, sets: [...i.sets] })
    }
    return { ...w, items }
  }
  const workouts = new Map<DateKey, Workout>()
  const theirWorkouts = new Map(account.workouts.map((r) => [r.date, r]))
  for (const r of account.workouts) if (r.workout) workouts.set(r.date, r.workout)
  for (const w of phone.workouts) {
    const r = theirWorkouts.get(w.date)
    if (r && w.updatedAt <= r.at) continue
    workouts.set(w.date, moved(w))
    outbox.push({ key: `workout:${w.date}`, at: stamp() })
  }

  return { exercises: [...exercises.values()], workouts: [...workouts.values()], outbox }
}

/** Days, plates, the name and the split choice (rok.days), with the outbox notes for what the phone sends. */
export function mergeDays(mine: DayStore, account: AccountData): DayStore {
  // Days.
  const days: Record<DateKey, DayLog> = {}
  const notes: Record<string, number> = {}
  const theirDays = new Map(account.days.map((r) => [r.date, r]))
  for (const r of account.days) if (r.day) days[r.date] = r.day
  for (const [date, d] of Object.entries(mine.days)) {
    const r = theirDays.get(date)
    if (r && d.updatedAt <= r.at) continue
    days[date] = d
    notes[`day:${date}`] = stamp()
  }

  // Plates.
  const phoneHasDays = Object.keys(mine.days).length > 0
  let types: SessionType[]
  let platesAt = mine.sync?.platesAt
  let sendPlates = false
  if (!account.plates) {
    types = mine.types
    sendPlates = phoneHasDays || mine.settings.splitChosen
    if (sendPlates) platesAt ??= stamp()
  } else if (!phoneHasDays || (mine.sync?.platesAt ?? 0) <= account.plates.at) {
    types = account.plates.types
    platesAt = account.plates.at
  } else {
    types = mine.types
    sendPlates = true
  }
  const losing = types === mine.types ? (account.plates?.types ?? []) : mine.types
  const used = new Set(Object.values(days).map((d) => d.gym))
  const back = losing.filter((t) => used.has(t.id) && !types.some((x) => x.id === t.id)).map((t) => ({ ...t, archived: true }))
  if (back.length) {
    types = [...types, ...back]
    sendPlates = true
    platesAt = stamp()
  }
  if (sendPlates) notes.plates = stamp()

  // The name, and whether the split chooser is done.
  const accountName = account.name?.trim() || undefined
  const name = accountName ?? mine.settings.name
  if (!accountName && mine.settings.name) notes.name = stamp()
  const { name: _, ...settings } = mine.settings
  const splitChosen = mine.settings.splitChosen || !!account.plates || account.days.some((r) => r.day)

  return {
    ...mine,
    types,
    days,
    settings: { ...settings, splitChosen, ...(name ? { name } : {}) },
    sync: { ...mine.sync, outbox: notes, ...(platesAt !== undefined ? { platesAt } : {}) },
  }
}
