import type { DateKey, DayLog } from '../storage/types'
import type { YearMonth } from './monthMath'
import { dayKey } from './monthMath'

type Days = Record<DateKey, DayLog>

const prefix = (ym: YearMonth) => dayKey(ym, 1).slice(0, 8) // 'YYYY-MM-'

/** Gym days and bouldering days are counted separately; a day with both counts once in each. */
export function monthCounts(days: Days, ym: YearMonth): { gym: number; boulder: number } {
  const p = prefix(ym)
  let gym = 0
  let boulder = 0
  for (const k in days) {
    if (!k.startsWith(p)) continue
    if (days[k].gym) gym++
    if (days[k].boulder) boulder++
  }
  return { gym, boulder }
}

export interface BarbellPlate {
  key: DateKey
  type: string // the plate id
}

export function barbellPlates(days: Days, ym: YearMonth): BarbellPlate[] {
  const p = prefix(ym)
  const out: BarbellPlate[] = []
  for (const k in days) {
    const gym = days[k].gym
    if (gym && k.startsWith(p)) out.push({ key: k, type: gym })
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : 1))
}

export function countsLine(c: { gym: number; boulder: number }): string {
  return `${c.gym} gym ${c.gym === 1 ? 'day' : 'days'}, ${c.boulder} bouldering`
}
