import type { DateKey } from '../storage/types'

// Calendar maths. Keys are always built from local date parts, never toISOString(),
// which converts to UTC and puts a Melbourne morning on the day before.

export interface YearMonth {
  y: number
  m: number // 0–11
}

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const pad = (n: number) => (n < 10 ? '0' : '') + n

export function dateKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Local noon, so zones that change clocks at midnight still land on the right day. */
export function keyToDate(k: DateKey): Date {
  return new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10), 12)
}

export function todayKey(now: Date = new Date()): DateKey {
  return dateKey(now)
}

export function monthOf(k: DateKey): YearMonth {
  return { y: +k.slice(0, 4), m: +k.slice(5, 7) - 1 }
}

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const i = ym.y * 12 + ym.m + delta
  return { y: Math.floor(i / 12), m: ((i % 12) + 12) % 12 }
}

export function sameMonth(a: YearMonth, b: YearMonth): boolean {
  return a.y === b.y && a.m === b.m
}

/** Monday-based column (0–6) of a date. */
export function weekdayMon(d: Date): number {
  return (d.getDay() + 6) % 7
}

export function monthLayout(ym: YearMonth): { lead: number; length: number; rows: 4 | 5 | 6 } {
  const lead = weekdayMon(new Date(ym.y, ym.m, 1, 12))
  const length = new Date(ym.y, ym.m + 1, 0, 12).getDate()
  return { lead, length, rows: Math.ceil((lead + length) / 7) as 4 | 5 | 6 }
}

export function dayKey(ym: YearMonth, day: number): DateKey {
  return `${ym.y}-${pad(ym.m + 1)}-${pad(day)}`
}

export function dayKeysOf(ym: YearMonth): DateKey[] {
  const { length } = monthLayout(ym)
  return Array.from({ length }, (_, i) => dayKey(ym, i + 1))
}

/** "Tuesday 29 December" */
export function longDayName(k: DateKey): string {
  const d = keyToDate(k)
  return `${WEEKDAYS[weekdayMon(d)]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** "Tue 29 Dec". */
export function shortDayName(k: DateKey): string {
  const d = keyToDate(k)
  return `${WEEKDAYS[weekdayMon(d)].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`
}

/** Zero-padded keys sort as strings. */
export function isFuture(k: DateKey, today: DateKey): boolean {
  return k > today
}
