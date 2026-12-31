import { describe, expect, it } from 'vitest'
import { createClock } from './stamp'

describe('stamp', () => {
  it('is the time now when the clock moves on', () => {
    const clock = createClock()
    expect(clock(1000)).toBe(1000)
    expect(clock(2000)).toBe(2000)
  })
  it('never gives the same stamp twice, even within one millisecond', () => {
    const clock = createClock()
    expect([clock(1000), clock(1000), clock(1000)]).toEqual([1000, 1001, 1002])
  })
  it('never goes backwards when the phone clock is set back', () => {
    const clock = createClock()
    clock(5000)
    expect(clock(4000)).toBe(5001)
  })
  it('is later than any change already seen from another phone, whatever this clock says', () => {
    const clock = createClock()
    clock.raise(10_000)
    expect(clock(5000)).toBe(10_001)
    clock.raise(3000)
    expect(clock(5000)).toBe(10_002)
    clock.raise(Number.NaN)
    expect(clock(5000)).toBe(10_003)
  })
})
