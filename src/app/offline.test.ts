import { describe, expect, it } from 'vitest'
import { updateNow } from './offline'

describe('applying an update', () => {
  const ready = { visible: true, waiting: true, controlled: true, workoutOpen: false, screenOpen: false }
  it('happens when the app comes back to the front with a new version waiting', () => {
    expect(updateNow(ready)).toBe(true)
  })
  it('never happens in the middle of a workout, in the background, or with nothing waiting', () => {
    expect(updateNow({ ...ready, workoutOpen: true })).toBe(false)
    expect(updateNow({ ...ready, visible: false })).toBe(false)
    expect(updateNow({ ...ready, waiting: false })).toBe(false)
  })
  it('waits while any screen is open over the calendar, such as the profile or an import', () => {
    expect(updateNow({ ...ready, screenOpen: true })).toBe(false)
  })
  it('is left alone on the very first visit, before the app runs offline', () => {
    expect(updateNow({ ...ready, controlled: false })).toBe(false)
  })
})
