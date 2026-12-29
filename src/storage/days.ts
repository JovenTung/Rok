import type { DateKey, DayLog, DayStore, GymType, ThemeSetting } from './types'

// The day store lives in localStorage so the very first render already has the calendar.
// Everything here is pure except load/save, which take the Storage to use.

export const STORE_KEY = 'rok.days'
export const BROKEN_KEY = 'rok.days.broken'

const THEMES: ThemeSetting[] = ['system', 'light', 'dark']

export function emptyStore(): DayStore {
  return { version: 1, days: {}, settings: { theme: 'system' } }
}

function isStore(x: unknown): x is DayStore {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false
  const s = x as DayStore
  return s.version === 1 && !!s.days && typeof s.days === 'object' && !Array.isArray(s.days)
}

export function loadDayStore(storage: Storage): DayStore {
  let raw: string | null = null
  try {
    raw = storage.getItem(STORE_KEY)
    if (raw === null) return emptyStore()
    const parsed: unknown = JSON.parse(raw)
    if (!isStore(parsed)) throw new Error('Unexpected day store shape')
    const theme = parsed.settings?.theme
    return { version: 1, days: parsed.days, settings: { theme: THEMES.includes(theme) ? theme : 'system' } }
  } catch {
    // Keep the first broken copy: it is the one most likely to hold real data.
    try {
      if (raw !== null && storage.getItem(BROKEN_KEY) === null) storage.setItem(BROKEN_KEY, raw)
    } catch {
      /* storage unavailable: nothing more to keep */
    }
    return emptyStore()
  }
}

export function saveDayStore(storage: Storage, store: DayStore): boolean {
  try {
    storage.setItem(STORE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

function withDay(store: DayStore, key: DateKey, gym: GymType | null, boulder: boolean, now: number): DayStore {
  const days = { ...store.days }
  if (gym || boulder) days[key] = { gym, boulder, source: 'manual', updatedAt: now } satisfies DayLog
  else delete days[key]
  return { ...store, days }
}

/** Tapping the active type clears it; any other type replaces it. Bouldering is untouched. */
export function tapGym(store: DayStore, key: DateKey, type: GymType, now: number): DayStore {
  const day = store.days[key]
  return withDay(store, key, day?.gym === type ? null : type, day?.boulder ?? false, now)
}

export function toggleBoulder(store: DayStore, key: DateKey, now: number): DayStore {
  const day = store.days[key]
  return withDay(store, key, day?.gym ?? null, !day?.boulder, now)
}

export function setThemeSetting(store: DayStore, theme: ThemeSetting): DayStore {
  return { ...store, settings: { ...store.settings, theme } }
}
