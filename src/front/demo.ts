import { isIOS, type Device } from '../app/install'
import type { LoadedPlate } from '../barbell/Barbell'
import { dateKey, weekdayMon } from '../calendar/monthMath'
import type { Plate } from '../storage/plates'
import type { DateKey, DayLog } from '../storage/types'

// The front page's demo (PRD-next Part 5): tap a plate and it fills the next day of this
// week and goes on the bar. It lives only in memory and saves nothing.

export type DemoPick = 'gym' | 'upper' | 'lower' | 'jug'
export interface Demo {
  /** Counts up each time the week fills and starts again, so the bar reloads. */
  week: number
  /** What each day holds, from Monday on. */
  days: DemoPick[]
}

export const DEMO_PLATES: Plate[] = [
  { id: 'gym', name: 'Gym', colour: 'yellow', archived: false },
  { id: 'upper', name: 'Upper', colour: 'blue', archived: false },
  { id: 'lower', name: 'Lower', colour: 'red', archived: false },
]
const plateOf = (id: string | null) => DEMO_PLATES.find((p) => p.id === id) ?? null
export const demoPlate = plateOf

export const DEMO_START: Demo = { week: 0, days: ['upper', 'jug', 'lower'] }

/** Monday to Sunday of the week holding `today`, at local noon so a clock change can't skip a day. */
export function demoWeek(today: Date): DateKey[] {
  const monday = today.getDate() - weekdayMon(today)
  return Array.from({ length: 7 }, (_, i) => dateKey(new Date(today.getFullYear(), today.getMonth(), monday + i, 12)))
}

/** Fills the next day; after the seventh, the week starts again with this day. */
export function demoTap(d: Demo, pick: DemoPick): Demo {
  return d.days.length >= 7 ? { week: d.week + 1, days: [pick] } : { week: d.week, days: [...d.days, pick] }
}

export function demoCounts(d: Demo): { gym: number; boulder: number } {
  const boulder = d.days.filter((p) => p === 'jug').length
  return { gym: d.days.length - boulder, boulder }
}

/** The gym days, in order, as barbell plates. A bouldering day adds nothing to the bar. */
export function demoBar(d: Demo, week: DateKey[]): LoadedPlate[] {
  return d.days.flatMap((p, i) => (p === 'jug' ? [] : [{ key: week[i], colour: plateOf(p)!.colour }]))
}

/** The filled days as the calendar stores them, so the real day cells can draw them. */
export function demoLogs(d: Demo, week: DateKey[]): Record<DateKey, DayLog> {
  const logs: Record<DateKey, DayLog> = {}
  d.days.forEach((p, i) => {
    logs[week[i]] = { gym: p === 'jug' ? null : p, boulder: p === 'jug', source: 'manual', updatedAt: 0 }
  })
  return logs
}

export type MainButton = 'home-screen' | 'install' | 'start'

/**
 * iPhone and iPad install from the Share menu, so they get the steps. A phone browser that
 * offered to install (beforeinstallprompt) gets its own prompt. Anything else starts here.
 */
export function mainButton(device: Device, { canInstall, phone }: { canInstall: boolean; phone: boolean }): MainButton {
  if (isIOS(device)) return 'home-screen'
  return canInstall && phone ? 'install' : 'start'
}

/** Browsers inside apps such as Instagram, Facebook and WeChat, which often can't add to the Home Screen. */
export function inAppBrowser(userAgent: string): boolean {
  // Threads calls itself Barcelona. On an iPhone or iPad, an app's own web view names no browser,
  // where Safari, Chrome, Firefox and Edge all end with Safari/.
  return (
    /Instagram|Barcelona|FBAN|FBAV|FB_IAB|MicroMessenger|\bLine\/|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Pinterest/.test(userAgent) ||
    (/\b(iPhone|iPad|iPod)\b/.test(userAgent) && !/Safari\//.test(userAgent))
  )
}
