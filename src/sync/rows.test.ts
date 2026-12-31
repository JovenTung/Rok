import { describe, expect, it } from 'vitest'
import type { DayLog, Exercise, SessionType, Workout } from '../storage/types'
import { dayFrom, dayRow, exerciseFrom, exerciseRow, minusOneMinute, phoneTime, platesFrom, platesRow, serverTime, workoutFrom, workoutRow } from './rows'

const AT = Date.UTC(2026, 11, 30, 10, 0, 0, 123)

describe('time at the edge', () => {
  it('sends a phone time as an ISO string and reads it back to the millisecond', () => {
    expect(serverTime(AT)).toBe('2026-12-30T10:00:00.123Z')
    expect(phoneTime(serverTime(AT))).toBe(AT)
  })
  it('reads what Postgres returns: microseconds and +00:00', () => {
    expect(phoneTime('2026-12-30T10:00:00.123456+00:00')).toBe(AT)
    expect(phoneTime('2026-12-30T10:00:00+00:00')).toBe(Date.UTC(2026, 11, 30, 10))
    expect(phoneTime('2026-12-30T10:00:00.1+00:00')).toBe(Date.UTC(2026, 11, 30, 10, 0, 0, 100))
    expect(phoneTime('2026-12-30T21:00:00.5+11:00')).toBe(Date.UTC(2026, 11, 30, 10, 0, 0, 500))
    expect(phoneTime('2026-12-30 10:00:00.123+00')).toBe(AT)
  })
  it('gives NaN for anything that is not a time', () => {
    expect(phoneTime('yesterday')).toBeNaN()
    expect(phoneTime(42 as unknown as string)).toBeNaN()
  })
  it('never throws on a broken time: it goes as the oldest time, so anything newer wins', () => {
    expect(serverTime(NaN)).toBe('1970-01-01T00:00:00.000Z')
    expect(serverTime(Infinity)).toBe('1970-01-01T00:00:00.000Z')
  })
  it('starts each receive a minute before the last row received', () => {
    expect(minusOneMinute('2026-12-30T10:00:00.123456+00:00')).toBe('2026-12-30T09:59:00.123Z')
    expect(minusOneMinute(null)).toBeNull()
  })
})

describe('days', () => {
  const day: DayLog = { gym: 'push', boulder: true, source: 'strong', updatedAt: AT }
  it('sends a logged day with its own time', () => {
    expect(dayRow('2026-12-30', day, AT + 5)).toEqual({ date: '2026-12-30', gym: 'push', boulder: true, source: 'strong', updated_at: serverTime(AT) })
  })
  it('sends a cleared day as no plate and no bouldering, at the time it was cleared', () => {
    expect(dayRow('2026-12-30', undefined, AT)).toEqual({ date: '2026-12-30', gym: null, boulder: false, source: 'manual', updated_at: serverTime(AT) })
  })
  it('sends only what the table accepts, whatever a backup file held', () => {
    const odd = { gym: 'x'.repeat(65), boulder: 'yes', source: 'other', updatedAt: Number.NaN } as unknown as DayLog
    expect(dayRow('2026-12-30', odd, AT)).toEqual({ date: '2026-12-30', gym: null, boulder: false, source: 'manual', updated_at: serverTime(0) })
  })
  it('reads a day back', () => {
    expect(dayFrom({ date: '2026-12-30', gym: 'push', boulder: true, source: 'strong', updated_at: '2026-12-30T10:00:00.123+00:00' })).toEqual({ date: '2026-12-30', day, at: AT })
  })
  it('reads a row with no plate and no bouldering as a cleared day', () => {
    expect(dayFrom({ date: '2026-12-30', gym: null, boulder: false, source: 'manual', updated_at: serverTime(AT) })).toEqual({ date: '2026-12-30', day: null, at: AT })
  })
  it('skips rows that are not days', () => {
    expect(dayFrom({ date: '30/12/2026', gym: 'push', boulder: false, source: 'manual', updated_at: serverTime(AT) })).toBeNull()
    expect(dayFrom({ date: '2026-12-30', gym: 7, boulder: false, source: 'manual', updated_at: serverTime(AT) })).toBeNull()
    expect(dayFrom({ date: '2026-12-30', gym: 'push', boulder: false, source: 'manual', updated_at: 'soon' })).toBeNull()
    expect(dayFrom(null)).toBeNull()
  })
  it('reads an unknown source as manual', () => {
    expect(dayFrom({ date: '2026-12-30', gym: 'push', boulder: false, source: 'other', updated_at: serverTime(AT) })?.day?.source).toBe('manual')
  })
})

describe('workouts', () => {
  const w: Workout = {
    date: '2026-12-30',
    items: [{ exerciseId: 'bench-press', sets: [{ id: 's1', kg: 60, reps: 8, at: AT }] }],
    updatedAt: AT,
  }
  it('sends a workout with its items', () => {
    expect(workoutRow('2026-12-30', w, AT + 9)).toEqual({ date: '2026-12-30', items: w.items, updated_at: serverTime(AT) })
  })
  it('sends a removed workout as no items, at the time it was removed', () => {
    expect(workoutRow('2026-12-30', undefined, AT)).toEqual({ date: '2026-12-30', items: [], updated_at: serverTime(AT) })
  })
  it('reads a workout back, and no items as removed', () => {
    expect(workoutFrom({ date: '2026-12-30', items: w.items, updated_at: serverTime(AT) })).toEqual({ date: '2026-12-30', workout: w, at: AT })
    expect(workoutFrom({ date: '2026-12-30', items: [], updated_at: serverTime(AT) })).toEqual({ date: '2026-12-30', workout: null, at: AT })
  })
  it('keeps sets of exercises this phone has not heard of yet', () => {
    const items = [{ exerciseId: 'x-new', sets: [{ id: 's1', kg: 20, reps: 10, at: AT }] }]
    expect(workoutFrom({ date: '2026-12-30', items, updated_at: serverTime(AT) })?.workout?.items).toEqual(items)
  })
  it('drops broken sets and items but keeps the rest', () => {
    const items = [
      { exerciseId: 'bench-press', sets: [{ id: 's1', kg: 60, reps: 8, at: AT }, { id: 's2', kg: -1, reps: 8, at: AT }, 'junk'] },
      { exerciseId: '', sets: [] },
      'junk',
    ]
    expect(workoutFrom({ date: '2026-12-30', items, updated_at: serverTime(AT) })?.workout?.items).toEqual(w.items)
  })
  it('skips rows that are not workouts', () => {
    expect(workoutFrom({ date: '2026-12-30', items: 'x', updated_at: serverTime(AT) })).toBeNull()
    expect(workoutFrom({ date: 'x', items: [], updated_at: serverTime(AT) })).toBeNull()
  })
})

describe('exercises', () => {
  const e: Exercise = { id: 'x1', name: 'Hip thrust', types: ['legs'], area: 'legs', step: 5, lastUsedAt: AT, updatedAt: AT }
  it('sends the exercise as data, with deleted as its own column', () => {
    expect(exerciseRow(e)).toEqual({ id: 'x1', data: { name: 'Hip thrust', types: ['legs'], area: 'legs', step: 5, lastUsedAt: AT }, deleted: false, updated_at: serverTime(AT) })
    expect(exerciseRow({ ...e, deleted: true }).deleted).toBe(true)
  })
  it('sends an exercise from before sync with the oldest time', () => {
    const { updatedAt: _, ...old } = e
    expect(exerciseRow(old).updated_at).toBe(serverTime(0))
  })
  it('reads it back, deleted or not', () => {
    expect(exerciseFrom(exerciseRow(e))).toEqual(e)
    expect(exerciseFrom(exerciseRow({ ...e, deleted: true }))).toEqual({ ...e, deleted: true })
  })
  it('skips rows that are not exercises', () => {
    expect(exerciseFrom({ id: 'x1', data: { name: '' }, deleted: false, updated_at: serverTime(AT) })).toBeNull()
    expect(exerciseFrom({ id: '', data: { name: 'A' }, deleted: false, updated_at: serverTime(AT) })).toBeNull()
    expect(exerciseFrom({ id: 'x1', data: 'A', deleted: false, updated_at: serverTime(AT) })).toBeNull()
  })
})

describe('plates', () => {
  const types: SessionType[] = [
    { id: 'push', name: 'Push', colour: 'blue', areas: ['push'], archived: false },
    { id: 'old', name: 'Old', colour: 'red', areas: [], archived: true },
  ]
  it('sends the list with the time it last changed, and reads it back', () => {
    expect(platesRow(types, AT)).toEqual({ types, updated_at: serverTime(AT) })
    expect(platesFrom(platesRow(types, AT))).toEqual({ types, at: AT })
  })
  it('checks each plate the way a stored day store is checked', () => {
    const back = platesFrom({ types: [...types, { id: 'bad', colour: 'mauve' }], updated_at: serverTime(AT) })
    expect(back?.types).toEqual(types)
    expect(platesFrom({ types: 'x', updated_at: serverTime(AT) })).toBeNull()
  })
})
