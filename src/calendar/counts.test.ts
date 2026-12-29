import { describe, expect, it } from 'vitest'
import type { DayLog } from '../storage/types'
import { barbellPlates, countsLine, monthCounts } from './counts'

const log = (gym: DayLog['gym'], boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: 1 })
const DEC = { y: 2026, m: 11 }

describe('monthCounts', () => {
  it('counts gym only', () => {
    expect(monthCounts({ '2026-12-01': log('upper') }, DEC)).toEqual({ gym: 1, boulder: 0 })
  })
  it('counts bouldering only', () => {
    expect(monthCounts({ '2026-12-01': log(null, true) }, DEC)).toEqual({ gym: 0, boulder: 1 })
  })
  it('counts a day with both once in each', () => {
    expect(monthCounts({ '2026-12-01': log('gym', true) }, DEC)).toEqual({ gym: 1, boulder: 1 })
  })
  it('ignores a cleared day', () => {
    expect(monthCounts({ '2026-12-01': log(null, false) }, DEC)).toEqual({ gym: 0, boulder: 0 })
  })
  it('ignores other months', () => {
    const days = { '2026-11-30': log('lower', true), '2027-01-01': log('gym'), '2027-12-05': log('gym') }
    expect(monthCounts(days, DEC)).toEqual({ gym: 0, boulder: 0 })
  })
})

describe('barbellPlates', () => {
  it('lists gym days in date order with their type', () => {
    const days = {
      '2026-12-22': log('lower'),
      '2026-12-03': log(null, true),
      '2026-12-01': log('upper', true),
      '2026-12-15': log('gym'),
      '2026-11-30': log('gym'),
    }
    expect(barbellPlates(days, DEC)).toEqual([
      { key: '2026-12-01', type: 'upper' },
      { key: '2026-12-15', type: 'gym' },
      { key: '2026-12-22', type: 'lower' },
    ])
  })
})

describe('countsLine', () => {
  it('reads like the design', () => {
    expect(countsLine({ gym: 14, boulder: 5 })).toBe('14 gym days, 5 bouldering')
    expect(countsLine({ gym: 1, boulder: 0 })).toBe('1 gym day, 0 bouldering')
  })
})
