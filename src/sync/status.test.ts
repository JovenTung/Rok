import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DaySync } from '../storage/types'

// What the profile and the backup sheet say about online backup (PRD-next Part 6), without
// loading Supabase. Whether the app was built with the project's address decides whether
// backup is offered at all, so each test imports the module with the env it needs.

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function status(env: { url?: string; key?: string } = { url: 'https://x.supabase.co', key: 'sb_publishable_x' }) {
  vi.resetModules()
  vi.stubEnv('VITE_SUPABASE_URL', env.url ?? '')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', env.key ?? '')
  return import('./status')
}

const linked: DaySync = { owner: 'u1', email: 'me@example.com', signedIn: true, outbox: {} }

describe('backup state', () => {
  it('is unavailable when the app was built without the address or the key', async () => {
    expect((await status({ url: 'https://x.supabase.co' })).backupOf(linked, true)).toBe('unavailable')
    expect((await status({ key: 'sb_publishable_x' })).backupOf(linked, true)).toBe('unavailable')
  })

  it('is off when never signed in, or signed out', async () => {
    const s = await status()
    expect(s.backupOf(undefined, false)).toBe('off')
    expect(s.backupOf({ outbox: {} }, true)).toBe('off')
    expect(s.backupOf({ ...linked, signedIn: false }, false)).toBe('off')
  })

  it('is on when signed in with a session, and ended when the session is gone or ended during this visit', async () => {
    const s = await status()
    expect(s.backupOf(linked, true)).toBe('on')
    expect(s.backupOf(linked, false)).toBe('ended')
    expect(s.backupOf(linked, true, true)).toBe('ended')
    // The account was deleted on another phone: signed in, but no longer linked.
    expect(s.backupOf({ email: 'me@example.com', signedIn: true, outbox: {} }, false)).toBe('ended')
  })
})

describe('texts', () => {
  const now = Date.UTC(2026, 11, 31, 12)
  it('says how long ago, in whole units', async () => {
    const { agoText } = await status()
    expect(agoText(now, now)).toBe('Just now')
    expect(agoText(now - 59_000, now)).toBe('Just now')
    expect(agoText(now - 60_000, now)).toBe('1 minute ago')
    expect(agoText(now - 5 * 60_000, now)).toBe('5 minutes ago')
    expect(agoText(now - 60 * 60_000, now)).toBe('1 hour ago')
    expect(agoText(now - 23 * 3_600_000, now)).toBe('23 hours ago')
    expect(agoText(now - 24 * 3_600_000, now)).toBe('1 day ago')
    expect(agoText(now - 3 * 24 * 3_600_000, now)).toBe('3 days ago')
    // A phone whose clock went back: never "in the future".
    expect(agoText(now + 60_000, now)).toBe('Just now')
  })

  it('says when this phone last backed up', async () => {
    const { backedUpText } = await status()
    expect(backedUpText(undefined, now)).toBe('Not backed up yet')
    expect(backedUpText(now - 1000, now)).toBe('Backed up just now')
    expect(backedUpText(now - 2 * 3_600_000, now)).toBe('Backed up 2 hours ago')
  })

  it('counts changes waiting', async () => {
    const { waitingText } = await status()
    expect(waitingText(1)).toBe('1 change waiting for a connection')
    expect(waitingText(3)).toBe('3 changes waiting for a connection')
  })
})

describe('live state', () => {
  it('tells listeners only when something changed', async () => {
    const { liveSync } = await status()
    let told = 0
    const stop = liveSync.subscribe(() => told++)
    liveSync.set({ failed: true })
    liveSync.set({ failed: true })
    liveSync.set({ waiting: 2 })
    expect(told).toBe(2)
    expect(liveSync.get()).toEqual({ failed: true, waiting: 2, ended: false })
    stop()
    liveSync.set({ failed: false })
    expect(told).toBe(2)
  })
})
