// DEV ONLY. Made-up data from design/prototype-source.html: Jan–Nov 2026 from its seed()
// rules, December 2026 exactly as in the design screens. Never bundled in production;
// scripts/size.mjs fails the build if the sentinel below shows up in dist.
import { deleteDB, openDB } from 'idb'
import { STORE_KEY, loadDayStore } from '../storage/days'
import { defaultTypes, SPLITS } from '../storage/plates'
import { OPEN_KEY, SETS_KEY } from '../storage/repository'
import { SEED_EXERCISES } from '../storage/seedExercises'
import type { DateKey, DayLog, DayStore, Exercise, SessionType, SetCounts, TopSet, Workout } from '../storage/types'
import { DB_NAME, openWorkoutStore } from '../storage/workouts'
import { countsOf, topSetOf } from '../workout/prefill'

export const SENTINEL = 'ROK_DEV_SAMPLE'

/** home: home.png · logged: home-logged.png · ppl: home-push-pull-legs.png ·
 *  five: home-five-plates.png · fresh: nothing logged, the split chooser shows. */
export type SampleMode = 'home' | 'logged' | 'ppl' | 'five' | 'fresh'

const frac = (x: number) => x - Math.floor(x)
const pad = (n: number) => String(n).padStart(2, '0')

type Put = (m: number, n: number, gym: string | null, boulder: boolean) => void

function seedYear(put: Put, rename: (id: string) => string) {
  for (let m = 0; m < 11; m++) {
    const len = new Date(2026, m + 1, 0).getDate()
    for (let n = 1; n <= len; n++) {
      const w = (new Date(2026, m, n).getDay() + 6) % 7
      const h = Math.floor(frac(Math.sin(n * 12.9898 + m * 78.233) * 43758.5453) * 100)
      const q = m === 3 || m === 8 ? 30 : 0
      if (w === 0 && h < 80 - q) put(m, n, rename('upper'), false)
      if (w === 1 && h < 62) put(m, n, null, true)
      if (w === 2 && h < 60 - q) put(m, n, rename(h < 38 ? 'lower' : 'gym'), false)
      if (w === 3 && h < 70 - q) put(m, n, rename('upper'), h < 14)
      if (w === 4 && h < 60) put(m, n, h < 22 ? rename('gym') : null, true)
      if (w === 5 && h < 16) put(m, n, rename('gym'), false)
    }
  }
}

/** Gym, Upper and Lower days: version 1 data, and what the migration tests feed in. */
export function sampleDays(logged: boolean): Record<string, DayLog> {
  const days: Record<string, DayLog> = {}
  const put: Put = (m, n, gym, boulder) => {
    days[`2026-${pad(m + 1)}-${pad(n)}`] = { gym, boulder, source: 'manual', updatedAt: 0 }
  }
  seedYear(put, (id) => id)
  const december: [number, string | null, boolean?][] = [
    [1, 'upper'], [2, 'lower'], [3, null, true], [4, 'upper'], [7, 'gym'], [8, 'upper', true],
    [10, 'lower'], [11, null, true], [14, 'upper'], [15, 'gym'], [17, 'upper'], [18, null, true],
    [21, 'upper'], [22, 'lower'], [23, 'upper', true], [24, 'gym'], [28, 'upper'],
  ]
  for (const [n, gym, boulder] of december) put(11, n, gym, !!boulder)
  if (logged) put(11, 29, 'upper', true)
  return days
}

const PPL_RENAME: Record<string, string> = { upper: 'push', lower: 'legs', gym: 'pull' }

function splitDays(five: boolean): Record<string, DayLog> {
  const days: Record<string, DayLog> = {}
  const put: Put = (m, n, gym, boulder) => {
    days[`2026-${pad(m + 1)}-${pad(n)}`] = { gym, boulder, source: 'manual', updatedAt: 0 }
  }
  seedYear(put, (id) => PPL_RENAME[id])
  const december: [number, string | null, boolean?][] = [
    [1, 'push'], [2, 'legs'], [3, null, true], [4, 'push'], [7, five ? 'full' : 'pull'], [8, 'push', true],
    [10, 'legs'], [11, null, true], [14, 'push'], [15, five ? 'arms' : 'pull'], [17, 'push'], [18, null, true],
    [21, 'pull'], [22, 'legs'], [23, 'pull', true], [24, five ? 'full' : 'push'], [28, 'pull'],
  ]
  for (const [n, gym, boulder] of december) put(11, n, gym, !!boulder)
  return days
}

function fivePlates(): SessionType[] {
  return [
    ...SPLITS[1].plates.map((p) => ({ ...p, areas: [...p.areas] })),
    { id: 'arms', name: 'Arms', colour: 'purple', areas: ['push', 'pull'], archived: false },
    { id: 'full', name: 'Full body', colour: 'pink', areas: [], archived: false },
  ]
}

function sampleStore(mode: SampleMode, theme: DayStore['settings']['theme']): DayStore {
  const settings = { theme, splitChosen: mode !== 'fresh' }
  if (mode === 'fresh') return { version: 2, types: defaultTypes(), days: {}, settings }
  if (mode === 'ppl' || mode === 'five') {
    const types = mode === 'five' ? fivePlates() : SPLITS[1].plates.map((p) => ({ ...p, areas: [...p.areas] }))
    return { version: 2, types, days: splitDays(mode === 'five'), settings }
  }
  return { version: 2, types: defaultTypes(), days: sampleDays(mode === 'logged'), settings }
}

// The prototype's exercises and the sets behind workout.png and add-exercise.png.
// LAST is each exercise's most recent workout; earlier ones build up to it.
const LAST: Record<string, [string, number, number[], number]> = {
  'Bench press': ['bench-press', 60, [8, 8, 7], 0.76],
  'Incline dumbbell press': ['incline-dumbbell-press', 22.5, [10, 9, 9], 0.7],
  'Lateral raise': ['lateral-raise', 8, [15, 14, 12], 0.75],
  'Triceps pushdown': ['triceps-pushdown', 25, [12, 12, 10], 0.8],
  'Cable row': ['cable-row', 50, [10, 10, 9], 0.8],
  'Chest fly': ['chest-fly', 15, [12, 12, 11], 0.75],
  'Biceps curl': ['biceps-curl', 12.5, [10, 10, 8], 0.75],
  'Lat pulldown': ['lat-pulldown', 55, [10, 9, 8], 0.82],
  'Face pull': ['face-pull', 20, [15, 15, 15], 0.75],
  Squat: ['squat', 80, [6, 6, 5], 0.7],
  'Romanian deadlift': ['romanian-deadlift', 70, [8, 8, 8], 0.75],
  'Leg extension': ['leg-extension', 45, [12, 12, 10], 0.78],
  'Calf raise': ['calf-raise', 60, [15, 15, 14], 0.75],
  'Leg press': ['leg-press', 140, [10, 10, 10], 0.72],
  'Leg curl': ['leg-curl', 40, [12, 11, 10], 0.75],
  'Hip thrust': ['hip-thrust', 80, [10, 10, 9], 0.75],
}
const PLAN: Record<string, string[]> = {
  push: ['Bench press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown'],
  pull: ['Cable row', 'Lat pulldown', 'Face pull', 'Biceps curl'],
  legs: ['Squat', 'Romanian deadlift', 'Leg extension', 'Calf raise'],
  full: ['Squat', 'Bench press', 'Cable row', 'Lateral raise'],
  arms: ['Biceps curl', 'Triceps pushdown', 'Lateral raise'],
  upper: ['Bench press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown'],
  lower: ['Squat', 'Romanian deadlift', 'Leg extension', 'Calf raise'],
  gym: ['Leg press', 'Bench press', 'Cable row', 'Biceps curl'],
}
/** One of these joins a plate's plan in turn, except on its latest day. Upper's are add-exercise.png's list. */
const MORE: Record<string, string[]> = {
  push: ['Chest fly'],
  legs: ['Leg press', 'Leg curl', 'Hip thrust'],
  full: ['Leg press', 'Lat pulldown', 'Biceps curl'],
  upper: ['Cable row', 'Chest fly', 'Biceps curl', 'Lat pulldown', 'Face pull'],
  lower: ['Leg press', 'Leg curl', 'Hip thrust'],
  gym: ['Squat', 'Lateral raise', 'Chest fly', 'Leg extension', 'Triceps pushdown'],
}

const at = (date: DateKey, minute: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 18, minute).getTime()
}

/** A workout for every gym day, each exercise building up to its LAST sets on its latest day. */
function sampleWorkouts(days: Record<DateKey, DayLog>, logged: boolean): Workout[] {
  // History only: the logged sample's own day (29 December) gets the design's sets below.
  const dates = Object.keys(days).filter((k) => days[k].gym && k < '2026-12-29').sort()
  const latest = new Map(dates.map((k) => [days[k].gym!, k]))
  const seen = new Map<string, number>()
  const plans = dates.map((k) => {
    const g = days[k].gym!
    const n = seen.get(g) ?? 0
    seen.set(g, n + 1)
    const more = MORE[g] ?? []
    const names = [...(PLAN[g] ?? PLAN.full)]
    if (more.length && latest.get(g) !== k) names.push(more[n % more.length])
    return { date: k, names: names.filter((x, i) => names.indexOf(x) === i) }
  })
  const uses = new Map<string, DateKey[]>()
  for (const p of plans) for (const name of p.names) uses.set(name, [...(uses.get(name) ?? []), p.date])
  const workouts = plans.map(({ date, names }): Workout => ({
    date,
    updatedAt: at(date, 60),
    items: names.map((name, i) => {
      const [id, kg, reps, from] = LAST[name]
      const all = uses.get(name)!
      const k = all.indexOf(date)
      const step = id === 'lateral-raise' ? 1 : 2.5
      const w = k === all.length - 1 ? kg : Math.floor((kg * (from + ((1 - from) * k) / Math.max(1, all.length - 1))) / step) * step
      return { exerciseId: id, sets: reps.map((r, j) => ({ id: `${date}-${id}-${j}`, kg: w, reps: r, at: at(date, i * 10 + j * 3) })) }
    }),
  }))
  if (logged) {
    const date = '2026-12-29'
    const set = (kg: number, reps: number, m: number, i: string) => ({ id: `${date}-${i}`, kg, reps, at: at(date, m) })
    workouts.push({
      date,
      updatedAt: at(date, 20),
      items: [
        { exerciseId: 'bench-press', sets: [set(60, 8, 0, 'a'), set(62.5, 8, 4, 'b'), set(62.5, 7, 8, 'c')] },
        { exerciseId: 'incline-dumbbell-press', sets: [set(22.5, 10, 14, 'd'), set(22.5, 10, 18, 'e')] },
        { exerciseId: 'lateral-raise', sets: [] },
        { exerciseId: 'triceps-pushdown', sets: [] },
      ],
    })
  }
  return workouts
}

/** IndexedDB from scratch: the 16 prototype exercises and the sample workouts. Fresh: nothing, as on a new phone. */
async function installWorkouts(days: Record<DateKey, DayLog>, mode: SampleMode) {
  await deleteDB(DB_NAME)
  localStorage.removeItem(OPEN_KEY)
  if (mode === 'fresh') {
    localStorage.removeItem(SETS_KEY)
    return
  }
  ;(await openWorkoutStore()).close()
  const workouts = sampleWorkouts(days, mode === 'logged')
  const exercises = new Map<string, Exercise>()
  for (const [id] of Object.values(LAST)) exercises.set(id, { ...SEED_EXERCISES.find((e) => e.id === id)!, types: [] })
  const tops: TopSet[] = []
  const counts: SetCounts = {}
  for (const w of workouts) {
    const plate = days[w.date]?.gym ?? null
    for (const item of w.items) {
      const e = exercises.get(item.exerciseId)!
      const top = topSetOf(item.sets)
      if (top) tops.push({ exerciseId: e.id, date: w.date, kg: top.kg, reps: top.reps })
      if (plate && item.sets.length && !e.types.includes(plate)) e.types.push(plate)
      for (const s of item.sets) e.lastUsedAt = Math.max(e.lastUsedAt ?? 0, s.at)
    }
    const c = countsOf(w)
    if (c[1]) counts[w.date] = c
  }
  // add-exercise.png lists Upper's others in this order.
  const order = MORE.upper.map((n) => exercises.get(LAST[n][0])!)
  const newest = Math.max(...order.map((e) => e.lastUsedAt ?? 0))
  order.forEach((e, i) => (e.lastUsedAt = newest + (order.length - i) * 60_000))

  const db = await openDB(DB_NAME, 1)
  const tx = db.transaction(['exercises', 'workouts', 'topSets'], 'readwrite')
  await tx.objectStore('exercises').clear()
  for (const e of exercises.values()) void tx.objectStore('exercises').put(e)
  for (const w of workouts) void tx.objectStore('workouts').put(w)
  for (const t of tops) void tx.objectStore('topSets').put(t)
  await tx.done
  db.close()
  localStorage.setItem(SETS_KEY, JSON.stringify(counts))
}

export async function installSample(raw: string) {
  const mode: SampleMode = (['logged', 'ppl', 'five', 'fresh'] as const).find((m) => m === raw) ?? 'home'
  const { theme } = loadDayStore(localStorage).settings
  const store = sampleStore(mode, theme)
  localStorage.setItem(STORE_KEY, JSON.stringify(store))
  await installWorkouts(store.days, mode)
  console.info(SENTINEL, mode)
}
