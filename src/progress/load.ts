import { todayKey } from '../calendar/monthMath'
import { repository } from '../storage/repository'
import type { WorkoutStore } from '../storage/workouts'
import type { DateKey, TopSet } from '../storage/types'
import { rangeStart } from './series'

// The progress screen reads the top-set summary, never every set (PRD §5). A year of it is
// read after home's first paint and kept, and read again only once a workout has been
// written since, so the screen opens full in the frame of the tap.

export interface ProgressData {
  today: DateKey
  /** Every top set in the longest range (1Y). */
  tops: TopSet[]
  store: WorkoutStore
}

let held: { writes: number; data: ProgressData } | null = null
let reading: Promise<ProgressData> | null = null

const fresh = (store: WorkoutStore, today: DateKey) => !!held && held.writes === store.writes() && held.data.today === today

/** The data, if what's in memory is still right. */
export function preparedNow(): ProgressData | null {
  return held && fresh(held.data.store, todayKey()) ? held.data : null
}

/** Reads the year's top sets, unless nothing has been written since the last read. */
export async function prepare(): Promise<ProgressData> {
  const store = await repository().workouts()
  const today = todayKey()
  if (fresh(store, today)) return held!.data
  if (reading) return reading
  const writes = store.writes()
  reading = store.topSetsSince(rangeStart(today, 12)).then(
    (tops) => {
      reading = null
      const data = { today, tops, store }
      held = { writes, data }
      return data
    },
    (err) => {
      reading = null
      throw err
    },
  )
  return reading
}
