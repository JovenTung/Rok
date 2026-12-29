import { addMonths, dayKey, monthOf, sameMonth, type YearMonth } from '../calendar/monthMath'
import type { DateKey } from '../storage/types'

/** What the home screen shows: today, the day the tray edits, and the month on screen. */
export interface Nav {
  today: DateKey
  selected: DateKey
  view: YearMonth
}

const index = (ym: YearMonth) => ym.y * 12 + ym.m

export const canGoNext = (nav: Nav) => index(nav.view) < index(monthOf(nav.today))

/** Changes month. Future months stay closed; the new month selects today if it has it, else the 1st. */
export function goMonth(nav: Nav, delta: number): Nav {
  const view = addMonths(nav.view, delta)
  const thisMonth = monthOf(nav.today)
  if (index(view) > index(thisMonth)) return nav
  return { ...nav, view, selected: sameMonth(view, thisMonth) ? nav.today : dayKey(view, 1) }
}

/** Moves "today" on after midnight. If today was selected, the new today is selected and shown. */
export function rollToday(nav: Nav, now: DateKey): Nav {
  if (now === nav.today) return nav
  if (nav.selected !== nav.today) return { ...nav, today: now }
  return { today: now, selected: now, view: monthOf(now) }
}
