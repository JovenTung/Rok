import { describe, expect, it } from 'vitest'
import { goMonth, rollToday, type Nav } from './nav'

const dec: Nav = { today: '2026-12-29', selected: '2026-12-29', view: { y: 2026, m: 11 } }

describe('goMonth', () => {
  it('never opens a month after this one', () => {
    expect(goMonth(dec, 1)).toBe(dec)
  })
  it('selects the 1st in a past month', () => {
    expect(goMonth(dec, -1)).toEqual({ ...dec, selected: '2026-11-01', view: { y: 2026, m: 10 } })
  })
  it('selects today on coming back to this month', () => {
    const nov = goMonth(dec, -1)
    expect(goMonth(nov, 1)).toEqual(dec)
  })
  it('crosses into last year', () => {
    const jan: Nav = { today: '2027-01-02', selected: '2027-01-02', view: { y: 2027, m: 0 } }
    expect(goMonth(jan, -1).view).toEqual({ y: 2026, m: 11 })
  })
})

describe('rollToday', () => {
  it('changes nothing on the same day', () => {
    expect(rollToday(dec, '2026-12-29')).toBe(dec)
  })
  it('moves the selection along when today was selected', () => {
    expect(rollToday(dec, '2026-12-30')).toEqual({ today: '2026-12-30', selected: '2026-12-30', view: { y: 2026, m: 11 } })
  })
  it('keeps a past day the person picked', () => {
    const picked = { ...dec, selected: '2026-12-20' }
    expect(rollToday(picked, '2026-12-30')).toEqual({ ...picked, today: '2026-12-30' })
  })
  it('shows the new month when today was selected on the last day', () => {
    const eve: Nav = { today: '2026-12-31', selected: '2026-12-31', view: { y: 2026, m: 11 } }
    expect(rollToday(eve, '2027-01-01')).toEqual({ today: '2027-01-01', selected: '2027-01-01', view: { y: 2027, m: 0 } })
  })
})
