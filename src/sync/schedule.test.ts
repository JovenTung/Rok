import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createScheduler } from './schedule'
import { SessionEnded } from './types'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup(results: (() => Promise<void>)[] = []) {
  const runs: number[] = []
  const states: string[] = []
  const run = vi.fn(async () => {
    runs.push(Date.now())
    const next = results.shift()
    if (next) await next()
  })
  const s = createScheduler({ run, onState: (st) => states.push(st) })
  return { s, run, runs, states }
}

const fail = () => Promise.reject(new TypeError('Failed to fetch'))
const slow = (ms: number) => () => new Promise<void>((r) => setTimeout(r, ms))

describe('sync scheduling', () => {
  it('runs once for several asks before it starts', async () => {
    const { s, run } = setup()
    s.request(0)
    s.request(0)
    s.request(0)
    await vi.runAllTimersAsync()
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('waits 3 seconds after the last change', async () => {
    const { s, run } = setup()
    s.changed()
    await vi.advanceTimersByTimeAsync(2000)
    s.changed()
    await vi.advanceTimersByTimeAsync(2900)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('runs one sync at a time, and once more if asked while running', async () => {
    const { s, run } = setup([slow(1000)])
    s.request(0)
    await vi.advanceTimersByTimeAsync(10)
    s.request(0)
    s.request(0)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.runAllTimersAsync()
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('after failures waits 5 seconds, then 30, then 5 minutes', async () => {
    const { s, runs } = setup([fail, fail, fail, fail])
    const start = Date.now()
    s.request(0)
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 35_000 + 5 * 60_000 + 1000)
    expect(runs.map((t) => t - start)).toEqual([0, 5000, 35_000, 335_000, 635_000])
  })
  it('starts the waits again after a sync works', async () => {
    const { s, runs } = setup([fail, async () => {}, fail])
    const start = Date.now()
    s.request(0)
    await vi.advanceTimersByTimeAsync(6000)
    s.request(0)
    await vi.advanceTimersByTimeAsync(6000)
    expect(runs.map((t) => t - start)).toEqual([0, 5000, 6000, 11_000])
  })
  it('tries straight away when the connection comes back, even while waiting after a failure', async () => {
    const { s, runs } = setup([fail, fail])
    const start = Date.now()
    s.request(0)
    await vi.advanceTimersByTimeAsync(1000)
    s.online()
    await vi.advanceTimersByTimeAsync(0)
    expect(runs.map((t) => t - start)).toEqual([0, 1000])
  })
  it('stops trying when the sign-in has ended, until started again', async () => {
    const { s, run, states } = setup([() => Promise.reject(new SessionEnded())])
    s.request(0)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(run).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toBe('ended')
    s.request(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(run).toHaveBeenCalledTimes(1)
    s.resume()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('reports syncing, done and failed', async () => {
    const { s, states } = setup([fail])
    s.request(0)
    await vi.advanceTimersByTimeAsync(6000)
    expect(states).toEqual(['syncing', 'failed', 'syncing', 'done'])
  })
  it('lets a caller wait for a sync that has finished, and see whether it worked', async () => {
    const { s } = setup([fail])
    const first = s.syncNow()
    await vi.advanceTimersByTimeAsync(0)
    await expect(first).resolves.toBe(false)
    const second = s.syncNow()
    await vi.advanceTimersByTimeAsync(0)
    await expect(second).resolves.toBe(true)
  })
  it('asked while a sync is running, waits for a sync that starts after the ask', async () => {
    const { s, run } = setup([slow(1000), slow(1000)])
    s.request(0)
    await vi.advanceTimersByTimeAsync(10)
    let settled = false
    void s.syncNow().then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(1000)
    expect(run).toHaveBeenCalledTimes(2)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(settled).toBe(true)
  })
  it('does nothing once stopped', async () => {
    const { s, run } = setup()
    s.stop()
    s.request(0)
    s.changed()
    await vi.runAllTimersAsync()
    expect(run).not.toHaveBeenCalled()
  })
})
