import { describe, expect, it } from 'vitest'
import { sampleDays } from '../dev/sample'
import { MemoryStorage } from '../test/memoryStorage'
import { BROKEN_KEY, STORE_KEY, emptyStore, loadDayStore } from './days'
import { V1_COPY_KEY, toV2 } from './migrate'
import { DEFAULT_TYPES, plateLookup } from './plates'
import type { DayStore } from './types'

const v1 = (days: object, theme = 'system') => JSON.stringify({ version: 1, days, settings: { theme } })

function stored(raw: string) {
  const storage = new MemoryStorage()
  storage.setItem(STORE_KEY, raw)
  storage.writes = 0
  return storage
}

describe('loading version 1 data', () => {
  it('starts with the default plates when nothing is saved, and writes nothing', () => {
    const storage = new MemoryStorage()
    const store = loadDayStore(storage)
    expect(store).toEqual({ version: 2, types: DEFAULT_TYPES, days: {}, settings: { theme: 'system', splitChosen: false } })
    expect(storage.writes).toBe(0)
  })

  it('moves a year of days to version 2 without changing one', () => {
    const days = sampleDays(false)
    expect(Object.keys(days).length).toBeGreaterThan(150)
    const storage = stored(v1(days, 'dark'))
    const store = loadDayStore(storage)
    expect(store.version).toBe(2)
    expect(store.days).toEqual(days)
    expect(Object.values(store.days).every((d) => d.gym === null || ['gym', 'upper', 'lower'].includes(d.gym))).toBe(true)
    expect(store.types).toEqual(DEFAULT_TYPES)
    expect(store.settings).toEqual({ theme: 'dark', splitChosen: true })
    expect(JSON.parse(storage.getItem(STORE_KEY)!)).toEqual(store)
  })

  it('keeps an untouched copy of the version 1 data', () => {
    const raw = v1(sampleDays(true))
    const storage = stored(raw)
    loadDayStore(storage)
    expect(storage.getItem(V1_COPY_KEY)).toBe(raw)
  })

  it('never overwrites an existing copy', () => {
    const storage = stored(v1({ '2026-12-01': { gym: 'upper', boulder: false, source: 'manual', updatedAt: 1 } }))
    storage.setItem(V1_COPY_KEY, 'the first copy')
    loadDayStore(storage)
    expect(storage.getItem(V1_COPY_KEY)).toBe('the first copy')
  })

  it('marks the split as chosen only when a day is logged', () => {
    expect(loadDayStore(stored(v1({}, 'dark'))).settings).toEqual({ theme: 'dark', splitChosen: false })
  })

  it('changes nothing when loaded twice', () => {
    const storage = stored(v1(sampleDays(false)))
    const first = loadDayStore(storage)
    const copy = storage.getItem(V1_COPY_KEY)
    const writes = storage.writes
    const second = loadDayStore(storage)
    expect(second).toEqual(first)
    expect(storage.writes).toBe(writes)
    expect(storage.getItem(V1_COPY_KEY)).toBe(copy)
  })

  it('keeps broken data aside and leaves the version 1 copy alone', () => {
    const storage = stored('{"version":1,"days":')
    expect(loadDayStore(storage)).toEqual(emptyStore())
    expect(storage.getItem(BROKEN_KEY)).toBe('{"version":1,"days":')
    expect(storage.getItem(V1_COPY_KEY)).toBeNull()
  })

  it('goes ahead when the copy cannot be written, losing no day', () => {
    const days = sampleDays(false)
    const storage = stored(v1(days))
    storage.failWrites = true
    expect(loadDayStore(storage).days).toEqual(days)
  })
})

describe('toV2', () => {
  const days = { '2026-12-01': { gym: 'upper', boulder: true, source: 'manual', updatedAt: 1 } }

  it('keeps the same days object, without rewriting it', () => {
    const input = { version: 1, days, settings: { theme: 'light' } }
    expect(toV2(input)!.days).toBe(days)
  })

  it('keeps the name from the profile, cut to 24 characters, and drops one that is not text', () => {
    const v2 = (settings: object) => toV2({ version: 2, types: [], days: {}, settings })!.settings
    expect(v2({ theme: 'dark', splitChosen: true, name: 'Joven' })).toEqual({ theme: 'dark', splitChosen: true, name: 'Joven' })
    expect(v2({ name: 'x'.repeat(30) }).name).toHaveLength(24)
    expect(v2({ name: 3 })).not.toHaveProperty('name')
    expect(v2({ name: '  ' })).not.toHaveProperty('name')
  })

  it('gives the same result when run on its own output', () => {
    const once = toV2(JSON.parse(v1(sampleDays(true))))!
    expect(toV2(JSON.parse(JSON.stringify(once)))).toEqual(once)
    expect(toV2(once)).toEqual(once)
  })

  it('keeps a day whose plate is unknown, and shows it as a grey plate called Gym', () => {
    const odd = { '2026-12-02': { gym: 'gone-id', boulder: false, source: 'manual', updatedAt: 1 } }
    const store = toV2({ version: 1, days: odd })!
    expect(store.days['2026-12-02'].gym).toBe('gone-id')
    expect(plateLookup(store.types)('gone-id')).toEqual({ id: 'gone-id', name: 'Gym', colour: 'grey', archived: true })
  })

  it.each([
    ['no list', undefined],
    ['an empty list', []],
    ['a bad colour and a duplicate id', [
      { id: 'push', name: 'Push', colour: 'green', areas: [], archived: false },
      { id: 'pull', name: 'Pull', colour: 'red', areas: ['pull', 'arms'], archived: false },
      { id: 'pull', name: 'Pull again', colour: 'blue', areas: [], archived: false },
    ]],
  ])('normalises version 2 plates with %s, leaving days alone', (_, types) => {
    const store = toV2({ version: 2, types, days, settings: { theme: 'dark', splitChosen: true } })!
    expect(store.days).toBe(days)
    expect(store.types.some((t) => !t.archived)).toBe(true)
    expect(new Set(store.types.map((t) => t.id)).size).toBe(store.types.length)
    if (types?.length) expect(store.types).toEqual([{ id: 'pull', name: 'Pull', colour: 'red', areas: ['pull'], archived: false }])
  })

  it('cuts long names and fixes clashing colours', () => {
    const store = toV2({
      version: 2,
      types: [
        { id: 'a', name: 'A very long plate name', colour: 'blue', areas: [], archived: false },
        { id: 'b', name: 'B', colour: 'blue', areas: [], archived: false },
      ],
      days: {},
      settings: { theme: 'system', splitChosen: true },
    })!
    expect(store.types.map((t) => [t.name, t.colour])).toEqual([['A very long ', 'blue'], ['B', 'red']])
  })

  it.each([[null], [[]], [{ version: 3, days: {} }], [{ version: 1 }], [{ version: 2, days: [] }]])('returns null for %j', (x) => {
    expect(toV2(x)).toBeNull()
  })

  it('keeps a valid version 2 store as it is', () => {
    const store: DayStore = { ...emptyStore(), days: days as DayStore['days'], settings: { theme: 'light', splitChosen: true } }
    expect(toV2(store)).toEqual(store)
  })

  it('keeps the online backup notes kept with the days, checked', () => {
    const sync = {
      outbox: { 'day:2026-12-29': 5, plates: 6, name: 7, 'day:junk': 8, other: 9, 'day:2026-12-30': 'x' },
      platesAt: 6,
      owner: 'user-1',
      email: 'a@b.co',
      cursors: { days: '2026-12-30T10:00:00.123456+00:00', plates: 7, workouts: 'x' },
      backedUpAt: 10,
      signedIn: true,
      seen: 11,
      extra: true,
    }
    const store = toV2({ version: 2, types: [], days: {}, settings: {}, sync })!
    expect(store.sync).toEqual({
      outbox: { 'day:2026-12-29': 5, plates: 6, name: 7 },
      platesAt: 6,
      owner: 'user-1',
      email: 'a@b.co',
      cursors: { days: '2026-12-30T10:00:00.123456+00:00' },
      backedUpAt: 10,
      signedIn: true,
      seen: 11,
    })
    expect(toV2(store)).toEqual(store)
    expect(toV2({ version: 2, types: [], days: {}, settings: {}, sync: { outbox: {}, signedIn: 'yes', seen: 'x' } })!.sync).toEqual({ outbox: {} })
    expect(toV2({ version: 2, types: [], days: {}, settings: {}, sync: 'x' })!.sync).toBeUndefined()
  })
})
