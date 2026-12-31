import { describe, expect, it } from 'vitest'
import { defaultTypes, SPLITS } from '../storage/plates'
import { SEED_EXERCISES } from '../storage/seedExercises'
import type { DayLog, DayStore, Exercise, SessionType, SetEntry, Workout } from '../storage/types'
import { mergeFirstSignIn, type AccountData, type PhoneData } from './merge'

// PRD Part 6, "First sign-in on a phone": every rule.

const day = (gym: string | null, at: number, boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: at })
const seeds = () => SEED_EXERCISES.map((e) => ({ ...e, types: [] }))
let n = 0
const set = (kg: number, reps: number, at: number): SetEntry => ({ id: `s${n++}`, kg, reps, at })
const workout = (date: string, items: Record<string, SetEntry[]>, updatedAt: number): Workout => ({
  date,
  updatedAt,
  items: Object.entries(items).map(([exerciseId, sets]) => ({ exerciseId, sets })),
})
const store = (days: Record<string, DayLog>, extra: Partial<DayStore> = {}): DayStore => ({
  version: 2,
  types: defaultTypes(),
  days,
  settings: { theme: 'system', splitChosen: Object.keys(days).length > 0 },
  ...extra,
})
const phone = (p: Partial<PhoneData> = {}): PhoneData => ({ store: store({}), exercises: seeds(), workouts: [], ...p })
const account = (a: Partial<AccountData> = {}): AccountData => ({ days: [], workouts: [], exercises: [], plates: null, name: undefined, ...a })
const ppl = (): SessionType[] => SPLITS[1].plates.map((p) => ({ ...p, areas: [...p.areas] }))

describe('first sign-in merge', () => {
  it('days: whichever has the later change wins, and what only one side has is kept', () => {
    const m = mergeFirstSignIn(
      phone({ store: store({ '2026-12-01': day('upper', 20), '2026-12-02': day('lower', 10), '2026-12-03': day('gym', 5) }) }),
      account({ days: [{ date: '2026-12-01', day: day('push', 10), at: 10 }, { date: '2026-12-02', day: day('pull', 20), at: 20 }, { date: '2026-12-04', day: day('legs', 1), at: 1 }] }),
    )
    expect(m.store.days).toEqual({ '2026-12-01': day('upper', 20), '2026-12-02': day('pull', 20), '2026-12-03': day('gym', 5), '2026-12-04': day('legs', 1) })
    expect(Object.keys(m.store.sync!.outbox).filter((k) => k.startsWith('day:')).sort()).toEqual(['day:2026-12-01', 'day:2026-12-03'])
  })
  it('a day cleared online after the phone logged it is cleared; one cleared before stays', () => {
    const m = mergeFirstSignIn(
      phone({ store: store({ '2026-12-01': day('upper', 10), '2026-12-02': day('upper', 30) }) }),
      account({ days: [{ date: '2026-12-01', day: null, at: 20 }, { date: '2026-12-02', day: null, at: 20 }] }),
    )
    expect(Object.keys(m.store.days)).toEqual(['2026-12-02'])
  })
  it('workouts: whichever has the later change wins', () => {
    const mine = workout('2026-12-01', { squat: [set(100, 5, 1)] }, 30)
    const theirs = workout('2026-12-01', { 'bench-press': [set(60, 8, 1)] }, 20)
    const older = workout('2026-12-02', { squat: [set(90, 5, 1)] }, 10)
    const newer = workout('2026-12-02', { 'bench-press': [set(70, 8, 1)] }, 40)
    const m = mergeFirstSignIn(
      phone({ workouts: [mine, older] }),
      account({ workouts: [{ date: '2026-12-01', workout: theirs, at: 20 }, { date: '2026-12-02', workout: newer, at: 40 }] }),
    )
    expect(m.workouts.sort((a, b) => a.date.localeCompare(b.date))).toEqual([mine, newer])
    expect(m.outbox).toContainEqual(expect.objectContaining({ key: 'workout:2026-12-01' }))
    expect(m.outbox.some((e) => e.key === 'workout:2026-12-02')).toBe(false)
  })
  it('exercises: whichever has the later change wins; an exercise from before sync counts as oldest', () => {
    const mine: Exercise = { ...seeds()[0], name: 'Flat bench' }
    const theirs: Exercise = { ...seeds()[0], name: 'Bench', updatedAt: 5 }
    const m = mergeFirstSignIn(phone({ exercises: [mine, ...seeds().slice(1)] }), account({ exercises: [theirs] }))
    expect(m.exercises.find((e) => e.id === 'bench-press')?.name).toBe('Bench')
    const later = mergeFirstSignIn(phone({ exercises: [{ ...mine, updatedAt: 9 }, ...seeds().slice(1)] }), account({ exercises: [theirs] }))
    expect(later.exercises.find((e) => e.id === 'bench-press')?.name).toBe('Flat bench')
    expect(later.outbox).toContainEqual(expect.objectContaining({ key: 'exercise:bench-press' }))
  })
  it("built-in exercises nobody changed aren't sent", () => {
    const m = mergeFirstSignIn(phone(), account())
    expect(m.outbox.filter((e) => e.key.startsWith('exercise:'))).toEqual([])
    expect(m.exercises).toHaveLength(SEED_EXERCISES.length)
  })
  it("two exercises with the same name (ignoring case and spaces) become one, with the account's id, and the phone's sets move to it", () => {
    const mine: Exercise = { id: 'xmine', name: 'Hip  Thrust', types: ['lower'], area: null, step: 5, lastUsedAt: 50, updatedAt: 50 }
    const theirs: Exercise = { id: 'xtheirs', name: 'hip thrust', types: ['legs'], area: 'legs', step: 2.5, lastUsedAt: 40, updatedAt: 40 }
    const both = workout('2026-12-01', { xmine: [set(100, 5, 2)], xtheirs: [set(90, 5, 1)] }, 60)
    const m = mergeFirstSignIn(
      phone({ exercises: [...seeds(), mine], workouts: [both, workout('2026-12-02', { xmine: [set(100, 5, 3)] }, 60)] }),
      account({ exercises: [theirs] }),
    )
    expect(m.exercises.some((e) => e.id === 'xmine')).toBe(false)
    const one = m.exercises.find((e) => e.id === 'xtheirs')!
    expect(one).toMatchObject({ name: 'Hip  Thrust', types: ['legs', 'lower'], lastUsedAt: 50 })
    const merged = m.workouts.find((w) => w.date === '2026-12-01')!
    expect(merged.items).toHaveLength(1)
    expect(merged.items[0].exerciseId).toBe('xtheirs')
    expect(merged.items[0].sets.map((s) => s.kg)).toEqual([90, 100])
    expect(m.workouts.find((w) => w.date === '2026-12-02')!.items[0].exerciseId).toBe('xtheirs')
    expect(m.outbox).toContainEqual(expect.objectContaining({ key: 'exercise:xtheirs' }))
  })
  it("plates on a phone with no logged days: the account's plates", () => {
    const m = mergeFirstSignIn(phone({ store: store({}, { sync: { outbox: {}, platesAt: 99 } }) }), account({ plates: { types: ppl(), at: 1 } }))
    expect(m.store.types).toEqual(ppl())
    expect(m.store.sync!.outbox.plates).toBeUndefined()
  })
  it('plates on a phone with days: the later list wins, and a plate a day still uses comes back archived', () => {
    const mine = store({ '2026-12-01': day('upper', 5) }, { sync: { outbox: {}, platesAt: 1 } })
    const m = mergeFirstSignIn(phone({ store: mine }), account({ plates: { types: ppl(), at: 2 } }))
    expect(m.store.types.map((t) => [t.id, t.archived])).toEqual([['push', false], ['pull', false], ['legs', false], ['upper', true]])
    expect(m.store.sync!.outbox.plates).toBeGreaterThan(0)
    const later = mergeFirstSignIn(phone({ store: { ...mine, sync: { outbox: {}, platesAt: 3 } } }), account({ plates: { types: ppl(), at: 2 }, days: [{ date: '2026-12-02', day: day('push', 1), at: 1 }] }))
    expect(later.store.types.map((t) => [t.id, t.archived])).toEqual([['gym', false], ['upper', false], ['lower', false], ['push', true]])
  })
  it("plates from before sync count as oldest, but are sent when the account has none", () => {
    const mine = store({ '2026-12-01': day('push', 5) }, { types: ppl() })
    expect(mergeFirstSignIn(phone({ store: mine }), account({ plates: { types: defaultTypes(), at: 1 } })).store.types[0].id).toBe('gym')
    const none = mergeFirstSignIn(phone({ store: mine }), account())
    expect(none.store.types).toEqual(ppl())
    expect(none.store.sync!.outbox.plates).toBeGreaterThan(0)
  })
  it("a fresh phone that never chose a split doesn't send its plates", () => {
    expect(mergeFirstSignIn(phone(), account()).store.sync!.outbox.plates).toBeUndefined()
  })
  it("the name: the account's if it has one, otherwise the phone's is sent", () => {
    const named = store({}, { settings: { theme: 'dark', splitChosen: false, name: 'Jo' } })
    expect(mergeFirstSignIn(phone({ store: named }), account({ name: 'Joven' })).store.settings).toEqual({ theme: 'dark', splitChosen: false, name: 'Joven' })
    const sent = mergeFirstSignIn(phone({ store: named }), account())
    expect(sent.store.settings.name).toBe('Jo')
    expect(sent.store.sync!.outbox.name).toBeGreaterThan(0)
  })
  it('the split chooser is done once the account has plates or days', () => {
    expect(mergeFirstSignIn(phone(), account({ plates: { types: ppl(), at: 1 } })).store.settings.splitChosen).toBe(true)
    expect(mergeFirstSignIn(phone(), account()).store.settings.splitChosen).toBe(false)
  })
  it('keeps the theme and the sync notes it is given, and leaves no old outbox behind', () => {
    const mine = store({}, { settings: { theme: 'dark', splitChosen: false }, sync: { outbox: { 'day:2026-01-01': 5, name: 4 }, email: 'a@b.co' } })
    const m = mergeFirstSignIn(phone({ store: mine }), account())
    expect(m.store.settings.theme).toBe('dark')
    expect(m.store.sync).toMatchObject({ email: 'a@b.co', outbox: {} })
  })
})
