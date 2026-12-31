import { AREAS, COLOUR_ORDER, MAX_NAME, MAX_PLATES, defaultTypes } from './plates'
import type { Area, DaySync, DayStore, PlateColour, SessionType, ThemeSetting } from './types'

// Day store versions. Version 1 had the three fixed types gym, upper and lower on each
// day. Version 2 adds the user's plates (`types`) and keeps those three ids, so every
// day already logged stays correct without being rewritten.

/** An untouched copy of the version 1 data is kept here, written once. */
export const V1_COPY_KEY = 'rok.days.v1'

const THEMES: ThemeSetting[] = ['system', 'light', 'dark']
/** The profile name: optional, up to 24 characters. */
export const MAX_PERSON_NAME = 24

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

/** A checked plate list: unusable entries dropped, at most five active, each in its own colour. */
export function toPlates(raw: unknown): SessionType[] {
  const out: SessionType[] = []
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!isRecord(t) || typeof t.id !== 'string' || !t.id || out.some((x) => x.id === t.id)) continue
    if (!COLOUR_ORDER.includes(t.colour as PlateColour)) continue
    const name = typeof t.name === 'string' && t.name.trim() ? t.name.slice(0, MAX_NAME) : 'Plate'
    const areas = Array.isArray(t.areas) ? AREAS.filter((a) => (t.areas as unknown[]).includes(a)) : []
    out.push({ id: t.id, name, colour: t.colour as PlateColour, areas: areas as Area[], archived: t.archived === true })
  }
  // Active plates: at most five, each in its own colour.
  const used = new Set<PlateColour>()
  let active = 0
  for (const t of out) {
    if (t.archived) continue
    if (++active > MAX_PLATES) {
      t.archived = true
      continue
    }
    if (used.has(t.colour)) t.colour = COLOUR_ORDER.find((c) => !used.has(c))!
    used.add(t.colour)
  }
  if (active === 0) return [...defaultTypes(), ...out.filter((t) => !defaultTypes().some((d) => d.id === t.id))]
  return out
}

const OUTBOX_KEY = /^(day:\d{4}-\d{2}-\d{2}|plates|name)$/
const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const text = (x: unknown) => (typeof x === 'string' && x ? x : undefined)

/** The online backup notes kept with the days, checked; anything unusable is left out. */
function toSync(x: unknown): DaySync | undefined {
  if (!isRecord(x)) return undefined
  const outbox: Record<string, number> = {}
  if (isRecord(x.outbox)) for (const [k, v] of Object.entries(x.outbox)) if (OUTBOX_KEY.test(k) && isTime(v)) outbox[k] = v
  const c = isRecord(x.cursors) ? x.cursors : {}
  const cursors = { ...(text(c.days) ? { days: text(c.days) } : {}), ...(text(c.plates) ? { plates: text(c.plates) } : {}) }
  return {
    outbox,
    ...(isTime(x.platesAt) ? { platesAt: x.platesAt } : {}),
    ...(text(x.owner) ? { owner: text(x.owner) } : {}),
    ...(text(x.email) ? { email: text(x.email) } : {}),
    ...(x.signedIn === true ? { signedIn: true } : {}),
    ...(Object.keys(cursors).length ? { cursors } : {}),
    ...(isTime(x.backedUpAt) ? { backedUpAt: x.backedUpAt } : {}),
    ...(isTime(x.seen) ? { seen: x.seen } : {}),
  }
}

/**
 * Turns stored data of any known version into a valid version 2 store, or null if it
 * isn't day store data at all. The days object is passed through as it is. Running it
 * on its own output gives the same store.
 */
export function toV2(x: unknown): DayStore | null {
  if (!isRecord(x) || (x.version !== 1 && x.version !== 2) || !isRecord(x.days)) return null
  const days = x.days as DayStore['days']
  const settings = isRecord(x.settings) ? x.settings : {}
  const theme = THEMES.includes(settings.theme as ThemeSetting) ? (settings.theme as ThemeSetting) : 'system'
  const logged = Object.keys(days).length > 0
  if (x.version === 1) return { version: 2, types: defaultTypes(), days, settings: { theme, splitChosen: logged } }
  const splitChosen = typeof settings.splitChosen === 'boolean' ? settings.splitChosen : logged
  const name = typeof settings.name === 'string' ? settings.name.trim().slice(0, MAX_PERSON_NAME) : ''
  const sync = toSync(x.sync)
  return { version: 2, types: toPlates(x.types), days, settings: name ? { theme, splitChosen, name } : { theme, splitChosen }, ...(sync ? { sync } : {}) }
}
