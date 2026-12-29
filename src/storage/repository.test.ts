import { describe, expect, it, vi } from 'vitest'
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

