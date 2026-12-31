import { activePlates } from '../storage/plates'
import type { DateKey, DayLog, DayStore, Exercise, SessionType, SetEntry, Workout, WorkoutItem } from '../storage/types'
import { cleanName } from '../workout/suggest'

// Import from Strong (PRD F7, PRD-next Part 2). The CSV is read on the phone; nothing is
// uploaded. Everything here is pure: the sheet reads the file, shows the preview, and
// hands the plan to the storage layer only after the user says yes.

export interface StrongSet {
  kg: number
  reps: number
  at: number
}
export interface StrongExercise {
  /** As written in Strong, trimmed. */
  name: string
  sets: StrongSet[]
}
export interface StrongSession {
  date: DateKey
  /** When the workout started, in local time. */
  at: number
  workout: string
  exercises: StrongExercise[]
}
export interface StrongFile {
  /** In the order they happened. */
  sessions: StrongSession[]
  /** Sets with no reps or a negative weight, such as timed or assisted ones. */
  leftOut: number
  /** Warm-up sets, which Strong marks W. Rok doesn't keep them. */
  warmUps: number
}

/** Rows of fields. Quotes may hold the delimiter, doubled quotes and new lines. Blank lines are skipped. */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let started = false
  const end = () => {
    row.push(field)
    if (row.length > 1 || row[0] !== '') rows.push(row)
    row = []
    field = ''
    started = false
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
    } else if (c === '"' && !started) {
      quoted = started = true
    } else if (c === delimiter) {
      row.push(field)
      field = ''
      started = false
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      end()
    } else {
      field += c
      started = true
    }
  }
  if (field !== '' || row.length) end()
  return rows
}

/** The delimiter of the first line: Strong uses commas, but some regions get semicolons. */
function delimiterOf(text: string): string {
  const line = text.slice(0, text.search(/\r|\n|$/))
  const outside = line.replace(/"[^"]*"/g, '')
  return (outside.match(/;/g)?.length ?? 0) > (outside.match(/,/g)?.length ?? 0) ? ';' : ','
}

const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
const pad = (n: number) => String(n).padStart(2, '0')
const number = (s: string) => (s.trim() === '' ? 0 : Number(s.trim().replace(',', '.')))

/** The sessions in a Strong export, or null if it isn't one. */
export function readStrong(raw: string): StrongFile | null {
  const text = raw.replace(/^﻿/, '')
  const rows = parseCsv(text, delimiterOf(text))
  if (rows.length < 2) return null
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const col = (name: string) => head.indexOf(name)
  const c = {
    date: col('date'),
    workout: col('workout name'),
    exercise: col('exercise name'),
    order: col('set order'),
    weight: head.findIndex((h) => h.startsWith('weight')),
    reps: col('reps'),
  }
  if (c.date < 0 || c.exercise < 0 || c.order < 0 || c.weight < 0 || c.reps < 0) return null

  // Strong writes a duration of 1,000 hours or more with an unquoted comma, so such a row
  // has extra fields. They all belong to Duration: columns after it are read from the end.
  const duration = col('duration')
  const field = (r: string[], i: number) => {
    const extra = r.length - head.length
    return (duration >= 0 && extra > 0 && i > duration ? r[i + extra] : r[i]) ?? ''
  }

  const sessions = new Map<string, StrongSession & { next: number }>()
  let leftOut = 0
  let warmUps = 0
  for (const r of rows.slice(1)) {
    const order = field(r, c.order).trim()
    if (/^w$/i.test(order)) warmUps++
    if (!/^\d+$/.test(order)) continue
    const m = DATE.exec(field(r, c.date).trim())
    const name = field(r, c.exercise).trim().replace(/\s+/g, ' ')
    if (!m || !name) continue
    const kg = number(field(r, c.weight))
    const reps = number(field(r, c.reps))
    if (!Number.isFinite(kg) || kg < 0 || !Number.isInteger(reps) || reps < 1) {
      leftOut++
      continue
    }
    const [y, mo, d, h = 0, mi = 0, s = 0] = m.slice(1).map((x) => (x === undefined ? undefined : Number(x))) as number[]
    const workout = c.workout < 0 ? '' : field(r, c.workout).trim()
    const key = `${m[0]}\n${workout}`
    let session = sessions.get(key)
    if (!session) {
      session = { date: `${y}-${pad(mo)}-${pad(d)}`, at: new Date(y, mo - 1, d, h, mi, s).getTime(), workout, exercises: [], next: 0 }
      sessions.set(key, session)
    }
    let ex = session.exercises.find((e) => e.name === name)
    if (!ex) session.exercises.push((ex = { name, sets: [] }))
    ex.sets.push({ kg, reps, at: session.at + 1000 * session.next++ })
  }
  if (!sessions.size) return null
  const list = [...sessions.values()].map(({ next: _, ...s }) => s).sort((a, b) => a.at - b.at)
  return { sessions: list, leftOut, warmUps }
}

/** Strong names its barbell lifts like "Bench Press (Barbell)". */
export const isBarbell = (name: string) => /\(barbell\)/i.test(name)

/**
 * The plate a Strong workout name goes to: a plate with that name, ignoring case; then
 * Push and Pull to a plate covering push or pull, and Legs to one covering legs; then a
 * plate with no areas, or the first plate.
 */
export function plateFor(workout: string, plates: readonly SessionType[]): string {
  const name = workout.trim().toLowerCase()
  const named = plates.find((p) => p.name.trim().toLowerCase() === name)
  if (named) return named.id
  const covering = (...areas: string[]) => {
    for (const a of areas) {
      const p = plates.find((x) => x.areas.includes(a as SessionType['areas'][number]))
      if (p) return p.id
    }
    return null
  }
  const byArea = /\bpush\b/.test(name) ? covering('push', 'pull') : /\bpull\b/.test(name) ? covering('pull', 'push') : /\blegs?\b/.test(name) ? covering('legs') : null
  return byArea ?? plates.find((p) => p.areas.length === 0)?.id ?? plates[0].id
}

/** What the user can change before importing. */
export interface Choices {
  /** Strong workout name → plate id. */
  plates: Record<string, string>
  /** Barbell lifts whose weights are per side, by their Strong name. */
  perSide: ReadonlySet<string>
}

/**
 * Days that stay as they are: logged by hand, or imported before and changed by hand
 * since. `saved` holds when each date's saved workout was last written.
 */
function keptByHand(date: DateKey, store: DayStore, saved: ReadonlyMap<DateKey, number>): boolean {
  const day = store.days[date]
  if (!day) return saved.has(date)
  if (day.source !== 'strong') return true
  return (saved.get(date) ?? 0) > day.updatedAt
}

export interface Preview {
  /** Each Strong workout name, and how many workouts had it. */
  names: { name: string; count: number }[]
  /** The plate each name goes to unless changed. */
  plates: Record<string, string>
  /** Each barbell lift, with the heaviest weight from its latest session as an example. */
  barbell: { name: string; example: number }[]
  first: DateKey
  last: DateKey
  /** Days in the file. */
  days: number
  sets: number
  /** Days that won't be touched because they were logged or changed by hand. */
  byHand: number
  /** Exercises that don't exist yet and will be made. */
  newExercises: number
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export function previewOf(file: StrongFile, store: DayStore, exercises: readonly Exercise[], saved: ReadonlyMap<DateKey, number>): Preview {
  const plates = activePlates(store)
  const counts = new Map<string, number>()
  const examples = new Map<string, number>()
  const known = new Set(exercises.map((e) => nameKey(e.name)))
  const unknown = new Set<string>()
  const dates = new Set<DateKey>()
  let sets = 0
  for (const s of file.sessions) {
    counts.set(s.workout, (counts.get(s.workout) ?? 0) + 1)
    dates.add(s.date)
    for (const e of s.exercises) {
      sets += e.sets.length
      if (!known.has(nameKey(e.name))) unknown.add(nameKey(e.name))
      // Sessions are in order, so the latest one's heaviest set ends up here.
      if (isBarbell(e.name)) examples.set(e.name, Math.max(...e.sets.map((x) => x.kg)))
    }
  }
  const names = [...counts].map(([name, count]) => ({ name, count }))
  return {
    names,
    plates: Object.fromEntries(names.map(({ name }) => [name, plateFor(name, plates)])),
    barbell: [...examples].map(([name, example]) => ({ name, example })),
    first: file.sessions[0].date,
    last: file.sessions[file.sessions.length - 1].date,
    days: dates.size,
    sets,
    byHand: [...dates].filter((d) => keptByHand(d, store, saved)).length,
    newExercises: unknown.size,
  }
}

export interface ImportPlan {
  /** One per day, oldest first. */
  workouts: Workout[]
  days: Record<DateKey, DayLog>
  /** Exercises to make or update (plate tags, when last used). */
  exercises: Exercise[]
  /** Days left as they are. */
  byHand: DateKey[]
  /** Days from an earlier import that are written again. */
  replacing: number
}

/** Per side means a 20 kg bar with that much on each side. */
export const perSideKg = (kg: number) => kg * 2 + 20

export function planImport(
  file: StrongFile,
  store: DayStore,
  exercises: readonly Exercise[],
  saved: ReadonlyMap<DateKey, number>,
  choices: Choices,
  now: number,
  newId: () => string,
): ImportPlan {
  const plates = activePlates(store)
  const byName = new Map(exercises.map((e) => [nameKey(e.name), e]))
  const changed = new Map<string, Exercise>()
  const exerciseFor = (name: string) => {
    const key = nameKey(name)
    let e = byName.get(key)
    if (!e) {
      e = { id: newId(), name: cleanName(name), types: [], area: null, step: 2.5, lastUsedAt: null }
      byName.set(key, e)
      changed.set(e.id, e)
    }
    return e
  }

  const byDate = new Map<DateKey, StrongSession[]>()
  for (const s of file.sessions) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s])

  const workouts: Workout[] = []
  const days: Record<DateKey, DayLog> = {}
  const byHand: DateKey[] = []
  let replacing = 0
  for (const date of [...byDate.keys()].sort()) {
    if (keptByHand(date, store, saved)) {
      byHand.push(date)
      continue
    }
    const sessions = byDate.get(date)!
    const plate = choices.plates[sessions[0].workout] ?? plateFor(sessions[0].workout, plates)
    const items: WorkoutItem[] = []
    let k = 0
    for (const s of sessions) {
      for (const e of s.exercises) {
        const ex = exerciseFor(e.name)
        let item = items.find((i) => i.exerciseId === ex.id)
        if (!item) items.push((item = { exerciseId: ex.id, sets: [] }))
        const side = isBarbell(e.name) && choices.perSide.has(e.name)
        for (const x of e.sets) item.sets.push({ id: `${date}-${k++}`, kg: side ? perSideKg(x.kg) : x.kg, reps: x.reps, at: x.at } satisfies SetEntry)
        const latest = Math.max(...e.sets.map((x) => x.at))
        const cur = changed.get(ex.id) ?? ex
        const types = cur.types.includes(plate) ? cur.types : [...cur.types, plate]
        const lastUsedAt = Math.max(cur.lastUsedAt ?? 0, latest)
        if (types !== cur.types || lastUsedAt !== cur.lastUsedAt || cur.deleted) {
          const next: Exercise = { ...cur, types, lastUsedAt }
          delete next.deleted
          changed.set(ex.id, next)
          byName.set(nameKey(ex.name), next)
        }
      }
    }
    if (store.days[date]?.source === 'strong') replacing++
    workouts.push({ date, items, updatedAt: now })
    days[date] = { gym: plate, boulder: store.days[date]?.boulder ?? false, source: 'strong', updatedAt: now }
  }
  return { workouts, days, exercises: [...changed.values()], byHand, replacing }
}
