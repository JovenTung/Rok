// The numbers behind the Progress screen (PRD F8 and F9). Pure functions over the top-set
// summary and the day store, so they're tested without a browser.

import { MONTHS } from '../calendar/monthMath'
import { plateLookup, type PlateTint } from '../storage/plates'
import { formatKg } from '../workout/prefill'
import type { Area, DateKey, DayLog, DayStore, PlateColour, SessionType, TopSet } from '../storage/types'

export { kgText } from '../workout/prefill'

/** Months shown: 3M, 6M and 1Y. Both tabs share it. */
export type Range = 3 | 6 | 12
export const RANGES: readonly Range[] = [3, 6, 12]
export const RANGE_NAME: Record<Range, string> = { 3: '3M', 6: '6M', 12: '1Y' }
export const SPAN: Record<Range, string> = { 3: '3 months', 6: '6 months', 12: 'a year' }

const parts = (k: DateKey) => k.split('-').map(Number) as [number, number, number]
/** Days since 1970 for a local date key, free of daylight saving. */
const dayNumber = (k: DateKey) => {
  const [y, m, d] = parts(k)
  return Date.UTC(y, m - 1, d) / 86_400_000
}
/** The day number of the Monday that starts k's week. */
const mondayOf = (k: DateKey) => {
  const n = dayNumber(k)
  return n - ((new Date(n * 86_400_000).getUTCDay() + 6) % 7)
}
const monthIndex = (k: DateKey) => {
  const [y, m] = parts(k)
  return y * 12 + m - 1
}
const pad = (n: number) => String(n).padStart(2, '0')

/** The range starts on the 1st of the month N - 1 months before today's, so 6M is six whole months. */
export function rangeStart(today: DateKey, range: Range): DateKey {
  const i = monthIndex(today) - (range - 1)
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`
}

export interface Point {
  date: DateKey
  kg: number
  reps: number
}

/** Heaviest first; the same weight goes to more reps, then to the later day. */
const heavier = (a: Point, b: Point) => b.kg - a.kg || b.reps - a.reps || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)

/** Which week (3M), fortnight (6M) or month (1Y) a day falls in, counted back from today. */
function periodOf(today: DateKey, range: Range): (k: DateKey) => number {
  if (range === 12) return (k) => monthIndex(today) - monthIndex(k)
  const size = range === 3 ? 1 : 2
  const now = mondayOf(today)
  return (k) => Math.floor((now - mondayOf(k)) / 7 / size)
}

/**
 * One exercise's line: the heaviest set per week (3M), fortnight (6M) or month (1Y), oldest
 * first. Empty periods are skipped, never drawn as zero. Two sessions that land in the same
 * period still make a chart: then each session is its own point.
 */
export function liftPoints(tops: TopSet[], today: DateKey, range: Range): Point[] {
  const from = rangeStart(today, range)
  const sessions = tops.filter((t) => t.date >= from && t.date <= today).map(({ date, kg, reps }) => ({ date, kg, reps }))
  const period = periodOf(today, range)
  const best = new Map<number, Point>()
  for (const s of sessions) {
    const p = period(s.date)
    const held = best.get(p)
    if (!held || heavier(s, held) < 0) best.set(p, s)
  }
  const points = best.size >= 2 || sessions.length < 2 ? [...best.values()] : sessions
  return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

const round2 = (n: number) => Math.round(n * 100) / 100

export interface Lift {
  id: string
  points: Point[]
  /** Last point's weight minus the first's. */
  change: number
  /** The latest session in the range. */
  last: DateKey
}

/** Every lift with at least two sessions in the range, most improved first. */
export function liftsInRange(tops: TopSet[], today: DateKey, range: Range): Lift[] {
  const from = rangeStart(today, range)
  const byLift = new Map<string, TopSet[]>()
  for (const t of tops) {
    if (t.date < from || t.date > today) continue
    const list = byLift.get(t.exerciseId)
    if (list) list.push(t)
    else byLift.set(t.exerciseId, [t])
  }
  const lifts: Lift[] = []
  for (const [id, list] of byLift) {
    if (list.length < 2) continue
    const points = liftPoints(list, today, range)
    lifts.push({ id, points, change: round2(points[points.length - 1].kg - points[0].kg), last: points[points.length - 1].date })
  }
  return lifts.sort((a, b) => b.change - a.change || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) || (a.id < b.id ? -1 : 1))
}

/** The lift trained most recently, which the screen opens on. */
export function latestLift(lifts: Lift[]): Lift | null {
  let pick: Lift | null = null
  for (const l of lifts) if (!pick || l.last > pick.last) pick = l
  return pick
}

/** "up 10 kg in 6 months", "down 2.5 kg in 3 months", "same as 3 months ago". */
export function changeNote(change: number, range: Range): string {
  if (change > 0) return `up ${formatKg(change)} kg in ${SPAN[range]}`
  if (change < 0) return `down ${formatKg(-change)} kg in ${SPAN[range]}`
  return `same as ${SPAN[range]} ago`
}

/** "+15 kg", "−2.5 kg" (a real minus sign), "Same". */
export function changeShort(change: number): string {
  if (change > 0) return `+${formatKg(change)} kg`
  if (change < 0) return `−${formatKg(-change)} kg`
  return 'Same'
}

export interface Axis {
  from: number
  to: number
  ticks: number[]
}

/** Three or four round grid lines that hold the line. */
export function kgAxis(lo: number, hi: number): Axis {
  const step = [1, 2.5, 5, 10, 20, 25].find((g) => Math.ceil(hi / g) - Math.floor(lo / g) <= 3) ?? 50
  const from = Math.floor(lo / step) * step
  const to = Math.max(from + step, Math.ceil(hi / step) * step)
  const ticks: number[] = []
  for (let i = 0; from + i * step <= to + 1e-9; i++) ticks.push(round2(from + i * step))
  return { from, to, ticks }
}

/**
 * The line's colour (F8): the first active plate that has areas and covers the lift's area.
 * Failing that, the active plate it's been logged under most, then the first plate.
 */
export function liftColour(area: Area | null, store: DayStore, dates: DateKey[]): PlateColour {
  const active = store.types.filter((t) => !t.archived)
  if (area) {
    const fits = active.find((t) => t.areas.length > 0 && t.areas.includes(area))
    if (fits) return fits.colour
  }
  const count = new Map<string, number>()
  for (const d of dates) {
    const id = store.days[d]?.gym
    if (id) count.set(id, (count.get(id) ?? 0) + 1)
  }
  let pick: SessionType | undefined
  for (const t of active) if ((count.get(t.id) ?? 0) > (pick ? (count.get(pick.id) ?? 0) : 0)) pick = t
  return (pick ?? active[0])?.colour ?? 'blue'
}

export interface MonthTotal {
  y: number
  m: number // 0 to 11
  gym: number
  boulder: number
  byPlate: Record<string, number>
}

/** Gym and bouldering days per month across the range, oldest first, empty months included. */
export function monthTotals(days: Record<DateKey, DayLog>, today: DateKey, range: Range): MonthTotal[] {
  const first = monthIndex(rangeStart(today, range))
  const months: MonthTotal[] = []
  for (let i = 0; i < range; i++) months.push({ y: Math.floor((first + i) / 12), m: (first + i) % 12, gym: 0, boulder: 0, byPlate: {} })
  for (const k in days) {
    if (k > today) continue
    const month = months[monthIndex(k) - first]
    if (!month) continue
    const d = days[k]
    if (d.gym) {
      month.gym++
      month.byPlate[d.gym] = (month.byPlate[d.gym] ?? 0) + 1
    }
    if (d.boulder) month.boulder++
  }
  return months
}

export interface Kind {
  id: string
  name: string
  /** Removed plates and unknown ids are grey on the chart, so an old blue Upper isn't read as a new blue Push. */
  colour: PlateTint
  archived: boolean
}

/** The chart's stacking order and the list: active plates in tray order, then removed ones that have days here. */
export function kindsInOrder(types: SessionType[], totals: MonthTotal[]): Kind[] {
  const used = new Set<string>()
  for (const t of totals) for (const id in t.byPlate) used.add(id)
  const lookup = plateLookup(types)
  const kinds: Kind[] = types.filter((t) => !t.archived).map((t) => ({ id: t.id, name: t.name, colour: t.colour, archived: false }))
  const gone = [...types.filter((t) => t.archived).map((t) => t.id), ...[...used].filter((id) => !types.some((t) => t.id === id)).sort()]
  for (const id of gone) if (used.has(id)) kinds.push({ id, name: lookup(id)!.name, colour: 'grey', archived: true })
  return kinds
}

/** Pixels per day: 8, or less when the busiest month wouldn't fit above or below the line. */
export function barUnit(totals: MonthTotal[], gymRoom: number, boulderRoom: number): number {
  let gym = 0
  let boulder = 0
  for (const t of totals) {
    gym = Math.max(gym, t.gym)
    boulder = Math.max(boulder, t.boulder)
  }
  return Math.min(8, gym ? gymRoom / gym : 8, boulder ? boulderRoom / boulder : 8)
}

/** "Last 6 months", or the month tapped, with its year when it isn't this year. */
export function daysTitle(range: Range, month: { y: number; m: number } | null, year: number): string {
  if (!month) return `Last ${range} months`
  return month.y === year ? MONTHS[month.m] : `${MONTHS[month.m]} ${month.y}`
}
