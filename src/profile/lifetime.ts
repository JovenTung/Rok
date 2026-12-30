import type { LoadedPlate } from '../barbell/Barbell'
import { MONTHS } from '../calendar/monthMath'
import { activePlates, plateLookup, type PlateTint } from '../storage/plates'
import type { DateKey, DayStore } from '../storage/types'
import { plural } from '../workout/counts'

// The profile's barbell holds all training so far (PRD-next Part 4): one plate for every
// `each` days of one plate, added in the order each one was reached, at most 20 plates.

const STEPS = [1, 10, 25, 50, 100] as const
const MOST = 20

export interface Lifetime {
  plates: LoadedPlate[]
  /** Days of one plate per barbell plate. */
  each: (typeof STEPS)[number]
  gym: number
  boulder: number
  /** The first day logged, gym or bouldering. */
  since: DateKey | null
  /** The colour of the plate with the most days, or the first plate's with none. */
  favourite: PlateTint
}

export function lifetime(store: DayStore): Lifetime {
  const keys = Object.keys(store.days)
    .filter((k) => store.days[k].gym || store.days[k].boulder)
    .sort()
  const perPlate = new Map<string, number>()
  let boulder = 0
  for (const k of keys) {
    const { gym, boulder: b } = store.days[k]
    if (gym) perPlate.set(gym, (perPlate.get(gym) ?? 0) + 1)
    if (b) boulder++
  }
  const fits = (n: number) => {
    let plates = 0
    for (const c of perPlate.values()) plates += Math.floor(c / n)
    return plates <= MOST
  }
  const each = STEPS.find(fits) ?? STEPS[STEPS.length - 1]

  const lookup = plateLookup(store.types)
  const running = new Map<string, number>()
  const plates: LoadedPlate[] = []
  for (const k of keys) {
    const gym = store.days[k].gym
    if (!gym) continue
    const c = (running.get(gym) ?? 0) + 1
    running.set(gym, c)
    if (c % each === 0) plates.push({ key: k, colour: lookup(gym)!.colour })
  }

  let top: string | null = null
  for (const t of store.types) if ((perPlate.get(t.id) ?? 0) > (top ? perPlate.get(top)! : 0)) top = t.id
  for (const [id, c] of perPlate) if (!top || c > perPlate.get(top)!) top = id
  const favourite = top ? lookup(top)!.colour : (activePlates(store)[0]?.colour ?? 'grey')

  let gym = 0
  for (const c of perPlate.values()) gym += c
  return { plates, each, gym, boulder, since: keys[0] ?? null, favourite }
}

/** "126 gym days, 57 bouldering since January", with the year when it isn't this year. */
export function totalsLine(l: Lifetime, today: DateKey): string {
  const counts = `${plural(l.gym, 'gym day')}, ${l.boulder} bouldering`
  if (!l.since) return counts
  const [y, m] = l.since.split('-').map(Number)
  return `${counts} since ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? '' : ` ${y}`}`
}

/** Said under the totals, except at one day a plate. */
export const eachLine = (each: number) => (each === 1 ? '' : `Each plate is ${each} days of one type`)
