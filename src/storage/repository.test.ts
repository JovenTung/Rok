import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import { STORE_KEY } from './days'
import { createRepository, flushWhenHidden } from './repository'

const K = '2026-12-29'

function setup() {
  const storage = new MemoryStorage()
  const pending: (() => void)[] = []
  const repo = createRepository(storage, (fn) => pending.push(fn))
  const runFrame = () => pending.splice(0).forEach((fn) => fn())
  return { storage, repo, runFrame, pending }
}

describe('repository', () => {
  it('shows an edit and notifies before returning', () => {
    const { repo } = setup()
    const seen: string[] = []
    repo.subscribe(() => seen.push(repo.getDays().days[K]?.gym ?? 'none'))
    repo.tapGym(K, 'upper')
    expect(repo.getDays().days[K].gym).toBe('upper')
    expect(seen).toEqual(['upper'])
  })
  it('does not write during the tap', () => {
    const { repo, storage } = setup()
    repo.tapGym(K, 'upper')
    expect(storage.getItem(STORE_KEY)).toBeNull()
  })
  it('coalesces several edits in one frame into one write', () => {
    const { repo, storage, runFrame } = setup()
    repo.tapGym(K, 'gym')
    repo.tapGym(K, 'upper')
    repo.tapGym(K, 'lower')
    repo.toggleBoulder(K)
    repo.toggleBoulder(K)
    runFrame()
    expect(storage.writes).toBe(1)
    expect(JSON.parse(storage.getItem(STORE_KEY)!).days[K]).toMatchObject({ gym: 'lower', boulder: false })
  })
  it('writes straight away on flush', () => {
    const { repo, storage } = setup()
    repo.toggleBoulder(K)
    repo.flush()
    expect(JSON.parse(storage.getItem(STORE_KEY)!).days[K].boulder).toBe(true)
  })
  it('does nothing on flush when nothing changed', () => {
    const { repo, storage } = setup()
    repo.flush()
    expect(storage.writes).toBe(0)
  })
  it('keeps working in memory when the write fails', () => {
    const { repo, storage, runFrame } = setup()
    storage.failWrites = true
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => {
      repo.tapGym(K, 'upper')
      runFrame()
      repo.flush()
    }).not.toThrow()
    expect(repo.getDays().days[K].gym).toBe('upper')
    warn.mockRestore()
  })
  it('loads what was saved before', () => {
    const { repo, runFrame, storage } = setup()
    repo.tapGym(K, 'lower')
    repo.setThemeSetting('dark')
    runFrame()
    const again = createRepository(storage, () => {})
    expect(again.getDays().days[K].gym).toBe('lower')
    expect(again.getDays().settings.theme).toBe('dark')
  })
  it('stops notifying after unsubscribe', () => {
    const { repo } = setup()
    const fn = vi.fn()
    const off = repo.subscribe(fn)
    off()
    repo.tapGym(K, 'gym')
    expect(fn).not.toHaveBeenCalled()
  })
})

describe('flushWhenHidden', () => {
  function page(state: 'visible' | 'hidden') {
    const doc = Object.assign(new EventTarget(), { visibilityState: state })
    const win = new EventTarget()
    return { doc, win }
  }

  it('saves a tap at once when the app goes to the background', () => {
    const { repo, storage } = setup()
    const { doc, win } = page('hidden')
    flushWhenHidden(repo, doc, win)
    repo.tapGym(K, 'upper')
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(JSON.parse(storage.getItem(STORE_KEY)!).days[K].gym).toBe('upper')
  })
  it('saves on pagehide', () => {
    const { repo, storage } = setup()
    const { doc, win } = page('visible')
    flushWhenHidden(repo, doc, win)
    repo.toggleBoulder(K)
    win.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(storage.getItem(STORE_KEY)!).days[K].boulder).toBe(true)
  })
  it('waits for the frame when the app comes back to the front', () => {
    const { repo, storage } = setup()
    const { doc, win } = page('visible')
    flushWhenHidden(repo, doc, win)
    repo.tapGym(K, 'gym')
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(storage.writes).toBe(0)
  })
})

describe('plate edits', () => {
  it('show at once and are saved after the frame, like day edits', () => {
    const { repo, storage, runFrame } = setup()
    repo.renamePlate('upper', 'Back')
    expect(repo.getDays().types[1].name).toBe('Back')
    expect(storage.writes).toBe(0)
    runFrame()
    expect(JSON.parse(storage.getItem(STORE_KEY)!).types[1].name).toBe('Back')
  })
  it('gives every added plate its own id', () => {
    const { repo } = setup()
    const a = repo.addPlate()
    const b = repo.addPlate()
    expect(a).not.toBe(b)
    expect(repo.getDays().types.map((t) => t.id)).toEqual(['gym', 'upper', 'lower', a, b])
  })
  it('chooses a split, removes, recolours, settles a name and undoes', () => {
    const { repo } = setup()
    repo.tapGym(K, 'upper')
    const before = repo.getDays().types
    repo.chooseSplit(1)
    expect(repo.getDays().types.filter((t) => !t.archived).map((t) => t.id)).toEqual(['push', 'pull', 'legs'])
    repo.restorePlates(before)
    expect(repo.getDays().types).toBe(before)
    repo.recolourPlate('gym', 'red')
    repo.removePlate('lower')
    repo.renamePlate('gym', 'upper')
    repo.settleName('gym', 'Gym')
    expect(repo.getDays().types.map((t) => [t.name, t.colour])).toEqual([['Gym', 'red'], ['Upper', 'blue']])
    expect(repo.getDays().days[K].gym).toBe('upper')
  })
  it('remembers that a split was chosen', () => {
    const { repo } = setup()
    repo.markSplitChosen()
    expect(repo.getDays().settings.splitChosen).toBe(true)
  })
})


describe('sets and workouts', () => {
  const S = 'rok.sets'
  const w = (items: Record<string, number>) => ({
    date: K,
    updatedAt: 1,
    items: Object.entries(items).map(([exerciseId, n]) => ({
      exerciseId,
      sets: Array.from({ length: n }, (_, i) => ({ id: `${exerciseId}${i}`, kg: 20, reps: 5, at: 1 })),
    })),
  })

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
  })

  it('reads the set counts in the first frame, and survives a broken copy', () => {
    const storage = new MemoryStorage()
    storage.setItem(S, JSON.stringify({ [K]: [2, 5] }))
    expect(createRepository(storage, () => {}).getSetCounts()).toEqual({ [K]: [2, 5] })
    storage.setItem(S, '{nope')
    expect(createRepository(storage, () => {}).getSetCounts()).toEqual({})
  })

  it('counts a saved workout at once, and stores the counts after the frame', async () => {
    const { repo, storage, runFrame } = setup()
    const seen: unknown[] = []
    repo.subscribe(() => seen.push(repo.getSetCounts()[K]))
    await repo.workouts()
    await repo.saveWorkout(w({ a: 3, b: 2, c: 0 }), 'upper', ['a', 'b'])
    expect(seen).toContainEqual([2, 5])
    expect(storage.getItem(S)).toBeNull()
    runFrame()
    expect(JSON.parse(storage.getItem(S)!)).toEqual({ [K]: [2, 5] })
    expect(await repo.loadWorkout(K)).toMatchObject({ date: K })
  })

  it('changing the plate of a day keeps its sets', async () => {
    const { repo } = setup()
    repo.tapGym(K, 'upper')
    await repo.saveWorkout(w({ a: 3 }), 'upper', ['a'])
    repo.tapGym(K, 'lower')
    expect(repo.getSetCounts()[K]).toEqual([1, 3])
    expect((await repo.loadWorkout(K))?.items[0].sets).toHaveLength(3)
  })

  it('removing a workout removes its count', async () => {
    const { repo } = setup()
    await repo.saveWorkout(w({ a: 3 }), 'upper', ['a'])
    await repo.removeWorkout(K)
    expect(repo.getSetCounts()[K]).toBeUndefined()
    expect(await repo.loadWorkout(K)).toBeNull()
  })

  it('corrects a stale count when the day is loaded', async () => {
    const { repo, storage } = setup()
    await repo.saveWorkout(w({ a: 3 }), 'upper', ['a'])
    const other = createRepository(storage, () => {})
    other.setDayCounts(K, [9, 9])
    await other.loadWorkout(K)
    expect(other.getSetCounts()[K]).toEqual([1, 3])
  })

  it('rebuilds every count when none were ever stored', async () => {
    const first = setup()
    await first.repo.saveWorkout(w({ a: 3 }), 'upper', ['a'])
    const fresh = createRepository(new MemoryStorage(), () => {})
    await fresh.workouts()
    expect(fresh.getSetCounts()).toEqual({ [K]: [1, 3] })
  })

  it('opens the store once', async () => {
    const { repo } = setup()
    expect(await repo.workouts()).toBe(await repo.workouts())
  })

  it('remembers an open workout for 3 hours', () => {
    const { repo } = setup()
    const now = 1_000_000
    repo.markOpen(K, now)
    expect(repo.openOnLaunch(now + 2.9 * 3600_000)).toBe(K)
    expect(repo.openOnLaunch(now + 3.1 * 3600_000)).toBeNull()
    repo.clearOpen()
    expect(repo.openOnLaunch(now)).toBeNull()
  })
})
