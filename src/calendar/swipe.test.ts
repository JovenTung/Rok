import { describe, expect, it } from 'vitest'
import { swipeStep } from './swipe'

describe('swipeStep', () => {
  it('goes to the next month on a swipe left', () => {
    expect(swipeStep(-120, 10)).toBe(1)
  })
  it('goes to the previous month on a swipe right', () => {
    expect(swipeStep(120, 0)).toBe(-1)
  })
  it('ignores short moves, which are taps', () => {
    expect(swipeStep(40, 0)).toBe(0)
    expect(swipeStep(-41, 0)).toBe(1)
  })
  it('ignores moves that are not clearly sideways', () => {
    expect(swipeStep(60, 50)).toBe(0)
    expect(swipeStep(-90, -59)).toBe(1)
  })
})
