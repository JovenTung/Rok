import { MONTHS, shortDayName } from '../calendar/monthMath'
import { rangeStart } from '../progress/series'
import type { DateKey, Exercise, SetEntry, TopSet } from '../storage/types'
import { plural } from '../workout/counts'
import { kgText } from '../workout/prefill'
import { cleanName } from '../workout/suggest'

// Exercises and one exercise (PRD-next Part 4): what the screens list and say.

const byRecent = (a: Exercise, b: Exercise) => (b.lastUsedAt ?? -1) - (a.lastUsedAt ?? -1) || a.name.localeCompare(b.name)

/** Every exercise but the deleted ones, most recently used first, then A to Z, filtered by the search. */
export function exerciseList(exercises: readonly Exercise[], query: string): Exercise[] {
  const q = cleanName(query).toLowerCase()
  return exercises.filter((e) => !e.deleted && (!q || e.name.toLowerCase().includes(q))).sort(byRecent)
}

/** The name to offer to create, if no exercise in the list has it. */
export function createName(exercises: readonly Exercise[], query: string): string | null {
  const name = cleanName(query)
  if (!name) return null
  const lower = name.toLowerCase()
  return exercises.some((e) => !e.deleted && e.name.toLowerCase() === lower) ? null : name
}

/** "62.5 kg × 8", "Body × 12". */
export const topText = (t: TopSet | undefined) => (t ? `${kgText(t.kg)} × ${t.reps}` : '')

function dayMonth(date: DateKey, today: DateKey) {
  const [y, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${y}`}`
}

/** Under the heaviest set: "8 reps, 28 December". */
export const bestNote = (t: TopSet, today: DateKey) => `${plural(t.reps, 'rep')}, ${dayMonth(t.date, today)}`

/** "Mon 28 Dec", with the year when it isn't this year. */
export const sessionDay = (date: DateKey, today: DateKey) => shortDayName(date) + (date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`)

export interface Session {
  date: DateKey
  sets: SetEntry[]
}

/** Progress charts a lift with at least two sessions in its range; a year is the longest. */
export const canChart = (newestFirst: readonly Session[], today: DateKey) => newestFirst.filter((s) => s.date >= rangeStart(today, 12)).length >= 2
