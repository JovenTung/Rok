import type { Area, DayStore, PlateColour, SessionType } from './types'

// The user's plates (session types). Everything here is pure: an edit returns a new
// store, never rewrites `days`, and returns the same store when nothing changes.
// A day always points at a plate id, so renaming or recolouring a plate changes every
// day on it, and removing a plate that has days only archives it.

/** The order new plates take colours in (PRD §4, colours). */
export const COLOUR_ORDER: PlateColour[] = ['blue', 'red', 'yellow', 'purple', 'pink']
export const AREAS: Area[] = ['push', 'pull', 'legs', 'core']
export const MAX_PLATES = 5
export const MAX_NAME = 12

/** Grey stands in for a plate whose id is missing from `types`. */
export type PlateTint = PlateColour | 'grey'

/** Barbell plate height out of 84, by colour, the way real plates go by weight. */
export const PLATE_HEIGHT: Record<PlateTint, number> = { blue: 66, red: 80, yellow: 54, purple: 73, pink: 60, grey: 54 }

/** What the screen needs to draw a day's plate. */
export interface Plate {
  id: string
  name: string
  colour: PlateTint
  archived: boolean
}

const UNKNOWN_NAME = 'Gym'

export const BUILT_IN_AREAS: Record<string, Area[]> = {
  gym: [],
  full: [],
  upper: ['push', 'pull', 'core'],
  lower: ['legs', 'core'],
  push: ['push', 'core'],
  pull: ['pull', 'core'],
  legs: ['legs', 'core'],
}

const builtIn = (id: string, name: string, colour: PlateColour): SessionType => ({
  id,
  name,
  colour,
  areas: [...(BUILT_IN_AREAS[id] ?? [])],
  archived: false,
})

export interface Split {
  name: string
  plates: SessionType[]
}

export const SPLITS: Split[] = [
  { name: 'Gym, upper, lower', plates: [builtIn('gym', 'Gym', 'yellow'), builtIn('upper', 'Upper', 'blue'), builtIn('lower', 'Lower', 'red')] },
  { name: 'Push, pull, legs', plates: [builtIn('push', 'Push', 'blue'), builtIn('pull', 'Pull', 'red'), builtIn('legs', 'Legs', 'yellow')] },
  { name: 'Upper, lower', plates: [builtIn('upper', 'Upper', 'blue'), builtIn('lower', 'Lower', 'red')] },
  { name: 'Full body', plates: [builtIn('full', 'Full body', 'blue')] },
]

const copyPlates = (plates: SessionType[]) => plates.map((p) => ({ ...p, areas: [...p.areas] }))

/** Gym, Upper and Lower: the plates before any choice, and what version 1 data used. */
export const DEFAULT_TYPES: readonly SessionType[] = Object.freeze(copyPlates(SPLITS[0].plates))
export const defaultTypes = (): SessionType[] => copyPlates(SPLITS[0].plates)

export const activePlates = (store: DayStore): SessionType[] => store.types.filter((t) => !t.archived)

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function hasDays(store: DayStore, id: string): boolean {
  for (const k in store.days) if (store.days[k].gym === id) return true
  return false
}

/** Swaps in a new plate list, dropping archived plates that no day uses any more. */
function withTypes(store: DayStore, types: SessionType[]): DayStore {
  return { ...store, types: types.filter((t) => !t.archived || hasDays(store, t.id)) }
}

function edit(store: DayStore, id: string, change: (t: SessionType) => SessionType): DayStore {
  const t = store.types.find((x) => x.id === id && !x.archived)
  if (!t) return store
  const next = change(t)
  return next === t ? store : withTypes(store, store.types.map((x) => (x === t ? next : x)))
}

/** Looks plates up by id. Results are cached, so the same id gives the same object. */
export function plateLookup(types: readonly SessionType[]): (id: string | null | undefined) => Plate | null {
  const cache = new Map<string, Plate>()
  for (const t of types) cache.set(t.id, { id: t.id, name: t.name, colour: t.colour, archived: t.archived })
  return (id) => {
    if (id == null) return null
    let p = cache.get(id)
    if (!p) cache.set(id, (p = { id, name: UNKNOWN_NAME, colour: 'grey', archived: true }))
    return p
  }
}

/** Live rename while typing; the tray shows every keystroke. */
export function renamePlate(store: DayStore, id: string, text: string): DayStore {
  const name = text.slice(0, MAX_NAME)
  return edit(store, id, (t) => (t.name === name ? t : { ...t, name }))
}

/**
 * Runs when the name field loses focus. An empty name, or one another active plate
 * has (ignoring case), goes back to `before`. A new plate (no days yet) named like an
 * archived one brings that plate back in its place, with the typed name and this colour.
 */
export function settleName(store: DayStore, id: string, before: string): DayStore {
  const t = store.types.find((x) => x.id === id && !x.archived)
  if (!t) return store
  const name = t.name.trim()
  const taken = store.types.some((x) => x !== t && !x.archived && sameName(x.name, name))
  if (!name || taken) return renamePlate(store, id, before)
  const old = store.types.find((x) => x.archived && sameName(x.name, name))
  if (old && !hasDays(store, id)) {
    const back = { ...old, name, colour: t.colour, archived: false }
    return withTypes(store, store.types.filter((x) => x !== old).map((x) => (x === t ? back : x)))
  }
  return renamePlate(store, id, name)
}

/** Picking a colour another active plate has swaps the two. */
export function recolourPlate(store: DayStore, id: string, colour: PlateColour): DayStore {
  const t = store.types.find((x) => x.id === id && !x.archived)
  if (!t || t.colour === colour) return store
  return withTypes(
    store,
    store.types.map((x) => (x === t ? { ...x, colour } : !x.archived && x.colour === colour ? { ...x, colour: t.colour } : x)),
  )
}

/** Adds a plate in the first unused colour, named "New plate" (or "New plate 2", …). */
export function addPlate(store: DayStore, id: string): DayStore {
  const active = activePlates(store)
  if (active.length >= MAX_PLATES) return store
  const colour = COLOUR_ORDER.find((c) => !active.some((t) => t.colour === c))!
  let name = 'New plate'
  for (let n = 2; active.some((t) => sameName(t.name, name)); n++) name = `New plate ${n}`
  return withTypes(store, [...store.types, { id, name, colour, areas: [], archived: false }])
}

/** Removes a plate: archived if a day uses it, deleted if not. The last plate stays. */
export function removePlate(store: DayStore, id: string): DayStore {
  if (activePlates(store).length <= 1) return store
  return edit(store, id, (t) => ({ ...t, archived: true }))
}

/**
 * Makes the split's plates the active list, in order. A plate the split shares an id
 * with comes back with the split's name and colour; the others are archived if they
 * have days and deleted if not.
 */
export function chooseSplit(store: DayStore, index: number): DayStore {
  const plates = copyPlates(SPLITS[index].plates)
  const rest = store.types.filter((t) => !plates.some((p) => p.id === t.id)).map((t) => (t.archived ? t : { ...t, archived: true }))
  return markSplitChosen(withTypes(store, [...plates, ...rest]))
}

/** The split the active plates match exactly (ids, names, colours, order), or -1. */
export function currentSplit(store: DayStore): number {
  const active = activePlates(store)
  return SPLITS.findIndex(
    (s) =>
      s.plates.length === active.length &&
      s.plates.every((p, i) => p.id === active[i].id && p.name === active[i].name && p.colour === active[i].colour),
  )
}

/** Undo: puts the plate list back as it was. Days were never touched. */
export function restorePlates(store: DayStore, types: SessionType[]): DayStore {
  return { ...store, types }
}

export function markSplitChosen(store: DayStore): DayStore {
  return store.settings.splitChosen ? store : { ...store, settings: { ...store.settings, splitChosen: true } }
}
