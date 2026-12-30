import { V1_COPY_KEY, toV2 } from './migrate'
import { defaultTypes } from './plates'
import type { DateKey, DayLog, DayStore, ThemeSetting } from './types'

// The day store lives in localStorage so the very first render already has the calendar.
// Everything here is pure except load/save, which take the Storage to use.

export const STORE_KEY = 'rok.days'
export const BROKEN_KEY = 'rok.days.broken'

export function emptyStore(): DayStore {
  return { version: 2, types: defaultTypes(), days: {}, settings: { theme: 'system', splitChosen: false } }
}

/**
 * Reads the day store. Version 1 data is moved to version 2 here, before the first
 * render: an untouched copy goes under V1_COPY_KEY first (never overwritten), then the
 * new store is saved at once so the move happens only once. Anything unreadable is kept
 * aside under BROKEN_KEY and the app starts empty.
 */
export function loadDayStore(storage: Storage): DayStore {
  let raw: string | null = null
  try {
    raw = storage.getItem(STORE_KEY)
    if (raw === null) return emptyStore()
    const parsed: unknown = JSON.parse(raw)
    const store = toV2(parsed)
    if (!store) throw new Error('Unexpected day store shape')
    if ((parsed as { version: number }).version === 1) {
      try {
        if (storage.getItem(V1_COPY_KEY) === null) storage.setItem(V1_COPY_KEY, raw)
      } catch {
        console.warn('Rok: could not keep a copy of the old day store')
      }
      saveDayStore(storage, store)
    }
    return store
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

function withDay(store: DayStore, key: DateKey, gym: string | null, boulder: boolean, now: number): DayStore {
  const days = { ...store.days }
  if (gym || boulder) days[key] = { gym, boulder, source: 'manual', updatedAt: now } satisfies DayLog
  else delete days[key]
  return { ...store, days }
}

/** Tapping the active type clears it; any other type replaces it. Bouldering is untouched. */
export function tapGym(store: DayStore, key: DateKey, type: string, now: number): DayStore {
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
