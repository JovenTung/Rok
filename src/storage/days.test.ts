import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import {
  BROKEN_KEY,
  STORE_KEY,
  emptyStore,
  loadDayStore,
  saveDayStore,
  setThemeSetting,
  tapGym,
  toggleBoulder,
} from './days'

const K = '2026-12-29'

describe('editing days', () => {
  it('sets a type on an empty day', () => {
    const s = tapGym(emptyStore(), K, 'upper', 5)
    expect(s.days[K]).toEqual({ gym: 'upper', boulder: false, source: 'manual', updatedAt: 5 })
  })
  it('replaces the type and keeps bouldering', () => {
    const s = tapGym(toggleBoulder(tapGym(emptyStore(), K, 'upper', 1), K, 2), K, 'lower', 3)
    expect(s.days[K]).toMatchObject({ gym: 'lower', boulder: true, updatedAt: 3 })
  })
  it('clears the type when the active one is tapped again', () => {
    const s = tapGym(toggleBoulder(tapGym(emptyStore(), K, 'upper', 1), K, 2), K, 'upper', 3)
    expect(s.days[K]).toMatchObject({ gym: null, boulder: true })
  })
  it('removes a day with nothing left on it', () => {
    const s = tapGym(tapGym(emptyStore(), K, 'gym', 1), K, 'gym', 2)
    expect(K in s.days).toBe(false)
    const t = toggleBoulder(toggleBoulder(emptyStore(), K, 1), K, 2)
    expect(K in t.days).toBe(false)
  })
  it('toggles bouldering without touching the type', () => {
    const s = toggleBoulder(tapGym(emptyStore(), K, 'gym', 1), K, 2)
    expect(s.days[K]).toMatchObject({ gym: 'gym', boulder: true })
  })
  it('marks hand edits as manual, even on an imported day', () => {
    const start = emptyStore()
    start.days[K] = { gym: 'upper', boulder: false, source: 'strong', updatedAt: 1 }
    expect(toggleBoulder(start, K, 9).days[K]).toMatchObject({ source: 'manual', updatedAt: 9 })
  })
  it('never mutates and keeps untouched days by identity', () => {
    const a = tapGym(emptyStore(), '2026-12-01', 'upper', 1)
    const b = tapGym(a, K, 'gym', 2)
    expect(a.days[K]).toBeUndefined()
    expect(b.days['2026-12-01']).toBe(a.days['2026-12-01'])
  })
  it('stores the theme setting', () => {
    expect(setThemeSetting(emptyStore(), 'dark').settings.theme).toBe('dark')
    expect(emptyStore().settings.theme).toBe('system')
  })
})

describe('loading and saving', () => {
  it('starts empty with nothing saved', () => {
    expect(loadDayStore(new MemoryStorage())).toEqual(emptyStore())
  })
  it('round-trips a store', () => {
    const storage = new MemoryStorage()
    const s = setThemeSetting(tapGym(emptyStore(), K, 'upper', 1), 'light')
    expect(saveDayStore(storage, s)).toBe(true)
    expect(loadDayStore(storage)).toEqual(s)
  })
  it('falls back to empty on broken JSON and keeps the broken copy', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORE_KEY, '{"version":1,"days":')
    expect(loadDayStore(storage)).toEqual(emptyStore())
    expect(storage.getItem(BROKEN_KEY)).toBe('{"version":1,"days":')
  })
  it('does not overwrite an earlier broken copy', () => {
    const storage = new MemoryStorage()
    storage.setItem(BROKEN_KEY, 'first')
    storage.setItem(STORE_KEY, 'second{')
    loadDayStore(storage)
    expect(storage.getItem(BROKEN_KEY)).toBe('first')
  })
  it.each([['[]'], ['{"version":2,"days":{},"settings":{"theme":"system"}}'], ['null'], ['{"version":1}']])(
    'treats %s as broken',
    (raw) => {
      const storage = new MemoryStorage()
      storage.setItem(STORE_KEY, raw)
      expect(loadDayStore(storage)).toEqual(emptyStore())
      expect(storage.getItem(BROKEN_KEY)).toBe(raw)
    },
  )
  it('fills in a missing or odd theme setting', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORE_KEY, '{"version":1,"days":{},"settings":{"theme":"pink"}}')
    expect(loadDayStore(storage).settings.theme).toBe('system')
  })
  it('reports a failed write instead of throwing', () => {
    const storage = new MemoryStorage()
    storage.failWrites = true
    expect(saveDayStore(storage, emptyStore())).toBe(false)
  })
})
