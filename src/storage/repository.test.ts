import { describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../test/memoryStorage'
import { STORE_KEY } from './days'
import { createRepository } from './repository'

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
