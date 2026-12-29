import { describe, expect, it } from 'vitest'
import { emptyStore } from './days'
import {
  COLOUR_ORDER,
  DEFAULT_TYPES,
  activePlates,
  addPlate,
  chooseSplit,
  currentSplit,
  markSplitChosen,
  plateLookup,
  recolourPlate,
  removePlate,
  renamePlate,
  restorePlates,
  settleName,
} from './plates'
import type { DayLog, DayStore } from './types'

const day = (gym: string | null, boulder = false): DayLog => ({ gym, boulder, source: 'manual', updatedAt: 1 })

/** Default plates, with days on Gym, Upper and Lower and one bouldering-only day. */
function logged(): DayStore {
  return {
    ...emptyStore(),
    days: {
      '2026-12-01': day('upper'),
      '2026-12-02': day('lower', true),
      '2026-12-03': day(null, true),
      '2026-12-07': day('gym'),
      '2026-12-08': day('upper', true),
    },
    settings: { theme: 'system', splitChosen: true },
  }
}

const names = (s: DayStore) => activePlates(s).map((t) => t.name)
const ids = (s: DayStore) => activePlates(s).map((t) => t.id)
const countOn = (s: DayStore, id: string) => Object.values(s.days).filter((d) => d.gym === id).length

describe('plateLookup', () => {
  it('finds a plate by id', () => {
    expect(plateLookup(DEFAULT_TYPES)('upper')).toEqual({ id: 'upper', name: 'Upper', colour: 'blue', archived: false })
  })
  it('gives an unknown id a grey plate called Gym, the same object every time', () => {
    const lookup = plateLookup(DEFAULT_TYPES)
    expect(lookup('nope')).toEqual({ id: 'nope', name: 'Gym', colour: 'grey', archived: true })
    expect(lookup('nope')).toBe(lookup('nope'))
    expect(lookup('gym')).toBe(lookup('gym'))
  })
  it('has no plate for a day without a type', () => {
    expect(plateLookup(DEFAULT_TYPES)(null)).toBeNull()
  })
})

describe('renaming', () => {
  it('keeps every day: the days object is the same', () => {
    const s0 = logged()
    const s = settleName(renamePlate(s0, 'upper', 'Back'), 'upper', 'Upper')
    expect(names(s)).toEqual(['Gym', 'Back', 'Lower'])
    expect(s.days).toBe(s0.days)
    expect(countOn(s, 'upper')).toBe(2)
    expect(plateLookup(s.types)('upper')!.name).toBe('Back')
  })
  it('shows each keystroke, cut to 12 characters', () => {
    expect(names(renamePlate(logged(), 'gym', ''))).toEqual(['', 'Upper', 'Lower'])
    expect(names(renamePlate(logged(), 'gym', 'Thirteen char'))[0]).toBe('Thirteen cha')
  })
  it('puts an empty name back when the field loses focus', () => {
    expect(names(settleName(renamePlate(logged(), 'gym', '   '), 'gym', 'Gym'))).toEqual(['Gym', 'Upper', 'Lower'])
  })
  it('puts back a name another plate has, ignoring case', () => {
    expect(names(settleName(renamePlate(logged(), 'lower', 'UPPER'), 'lower', 'Lower'))).toEqual(['Gym', 'Upper', 'Lower'])
  })
  it('trims spaces when the field loses focus', () => {
    expect(names(settleName(renamePlate(logged(), 'gym', ' Arms '), 'gym', 'Gym'))).toEqual(['Arms', 'Upper', 'Lower'])
  })
})

describe('removing', () => {
  it('archives a plate that has days and leaves the days alone', () => {
    const s0 = logged()
    const s = removePlate(s0, 'upper')
    expect(ids(s)).toEqual(['gym', 'lower'])
    expect(s.types.find((t) => t.id === 'upper')).toMatchObject({ name: 'Upper', colour: 'blue', archived: true })
    expect(s.days).toBe(s0.days)
    expect(plateLookup(s.types)('upper')).toEqual({ id: 'upper', name: 'Upper', colour: 'blue', archived: true })
  })
  it('deletes a plate with no days', () => {
    const s = removePlate(emptyStore(), 'upper')
    expect(s.types.map((t) => t.id)).toEqual(['gym', 'lower'])
  })
  it('never removes the last plate', () => {
    const one = removePlate(removePlate(emptyStore(), 'gym'), 'upper')
    expect(removePlate(one, 'lower')).toBe(one)
  })
  it('drops an archived plate once its last day is gone', () => {
    const s = removePlate(logged(), 'gym')
    const cleared = { ...s, days: { ...s.days } }
    delete cleared.days['2026-12-07']
    expect(removePlate(cleared, 'lower').types.some((t) => t.id === 'gym')).toBe(false)
  })
})

describe('changing split', () => {
  it('goes to push, pull, legs and back with every day as it started', () => {
    const s0 = logged()
    const ppl = chooseSplit(s0, 1)
    expect(names(ppl)).toEqual(['Push', 'Pull', 'Legs'])
    expect(ppl.types.filter((t) => t.archived).map((t) => t.id).sort()).toEqual(['gym', 'lower', 'upper'])
    expect(ppl.days).toBe(s0.days)
    const back = chooseSplit(ppl, 0)
    expect(back.types).toEqual(s0.types)
    expect(back.days).toBe(s0.days)
  })
  it('archives a plate logged under in between', () => {
    const ppl = chooseSplit(logged(), 1)
    const withPull = { ...ppl, days: { ...ppl.days, '2026-12-09': day('pull') } }
    const back = chooseSplit(withPull, 0)
    expect(ids(back)).toEqual(['gym', 'upper', 'lower'])
    expect(back.types.find((t) => t.id === 'pull')).toMatchObject({ name: 'Pull', archived: true })
    expect(back.days['2026-12-09']).toEqual(day('pull'))
  })
  it("brings an old plate back with the split's name and colour", () => {
    const renamed = recolourPlate(settleName(renamePlate(logged(), 'upper', 'Top'), 'upper', 'Upper'), 'upper', 'pink')
    const ul = chooseSplit(chooseSplit(renamed, 1), 2)
    expect(activePlates(ul)).toEqual([
      { id: 'upper', name: 'Upper', colour: 'blue', areas: ['push', 'pull', 'core'], archived: false },
      { id: 'lower', name: 'Lower', colour: 'red', areas: ['legs', 'core'], archived: false },
    ])
  })
  it('marks the split as chosen', () => {
    expect(chooseSplit(emptyStore(), 3).settings.splitChosen).toBe(true)
    expect(markSplitChosen(emptyStore()).settings.splitChosen).toBe(true)
  })
})

describe('undo', () => {
  it('restores the plates after a remove', () => {
    const s0 = logged()
    const undone = restorePlates(removePlate(s0, 'upper'), s0.types)
    expect(undone.types).toEqual(s0.types)
    expect(undone.days).toBe(s0.days)
  })
  it('restores the plates after a split change', () => {
    const s0 = logged()
    const undone = restorePlates(chooseSplit(s0, 1), s0.types)
    expect(undone.types).toEqual(s0.types)
    expect(undone.days).toBe(s0.days)
  })
})

describe('colours', () => {
  it('swaps with the plate that had the colour', () => {
    const s = recolourPlate(logged(), 'gym', 'blue')
    expect(activePlates(s).map((t) => t.colour)).toEqual(['blue', 'yellow', 'red'])
  })
  it('never leaves two active plates the same colour', () => {
    for (const t of DEFAULT_TYPES) {
      for (const c of COLOUR_ORDER) {
        const colours = activePlates(recolourPlate(logged(), t.id, c)).map((p) => p.colour)
        expect(new Set(colours).size).toBe(colours.length)
      }
    }
  })
})

describe('adding', () => {
  it('uses the first unused colour and a free name', () => {
    const s = addPlate(addPlate(emptyStore(), 'a'), 'b')
    expect(activePlates(s).slice(3)).toEqual([
      { id: 'a', name: 'New plate', colour: 'purple', areas: [], archived: false },
      { id: 'b', name: 'New plate 2', colour: 'pink', areas: [], archived: false },
    ])
  })
  it('stops at five plates', () => {
    const five = addPlate(addPlate(emptyStore(), 'a'), 'b')
    expect(addPlate(five, 'c')).toBe(five)
  })
  it('brings back an archived plate when a new one takes its name', () => {
    const s0 = removePlate(logged(), 'upper')
    const s1 = renamePlate(addPlate(s0, 'new'), 'new', 'upper')
    const s = settleName(s1, 'new', 'New plate')
    expect(activePlates(s)).toEqual([
      { id: 'gym', name: 'Gym', colour: 'yellow', areas: [], archived: false },
      { id: 'lower', name: 'Lower', colour: 'red', areas: ['legs', 'core'], archived: false },
      { id: 'upper', name: 'upper', colour: 'blue', areas: ['push', 'pull', 'core'], archived: false },
    ])
    expect(s.types.some((t) => t.id === 'new')).toBe(false)
    expect(countOn(s, 'upper')).toBe(2)
  })
  it('keeps a plate that already has days, even with an archived name', () => {
    const s0 = addPlate(removePlate(logged(), 'upper'), 'new')
    const used = { ...s0, days: { ...s0.days, '2026-12-10': day('new') } }
    const s = settleName(renamePlate(used, 'new', 'Upper'), 'new', 'New plate')
    expect(ids(s)).toEqual(['gym', 'lower', 'new'])
    expect(names(s)).toEqual(['Gym', 'Lower', 'Upper'])
  })
})

describe('currentSplit', () => {
  it('matches a split exactly, and nothing once changed by hand', () => {
    expect(currentSplit(emptyStore())).toBe(0)
    expect(currentSplit(chooseSplit(emptyStore(), 1))).toBe(1)
    expect(currentSplit(chooseSplit(emptyStore(), 3))).toBe(3)
    expect(currentSplit(settleName(renamePlate(emptyStore(), 'gym', 'Arms'), 'gym', 'Gym'))).toBe(-1)
    expect(currentSplit(recolourPlate(emptyStore(), 'gym', 'pink'))).toBe(-1)
    expect(currentSplit(addPlate(emptyStore(), 'a'))).toBe(-1)
  })
})
