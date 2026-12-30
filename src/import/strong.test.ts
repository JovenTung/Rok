import { describe, expect, it } from 'vitest'
import { DEFAULT_TYPES, SPLITS } from '../storage/plates'
import { SEED_EXERCISES } from '../storage/seedExercises'
import type { DateKey, DayLog, DayStore, Exercise, SessionType } from '../storage/types'
import { isBarbell, parseCsv, planImport, plateFor, previewOf, readStrong, type Choices } from './strong'

// Made-up exports in the shape of Strong's CSV. No real training data.
const HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'
const csv = (...rows: string[]) => '﻿' + [HEAD, ...rows].join('\n') + '\n'
const row = (date: string, workout: string, exercise: string, order: string | number, kg: number | string, reps: number | string) =>
  `"${date}","${workout}","45m","${exercise}","${order}","${kg}","${reps}","0","0","","",""`

const SAMPLE = csv(
  row('2026-03-02 07:10:00', 'Push Day', 'Bench Press (Barbell) ', 1, 40, 8),
  row('2026-03-02 07:10:00', 'Push Day', 'Bench Press (Barbell) ', 2, 42.5, 8),
  row('2026-03-02 07:10:00', 'Push Day', 'Bench Press (Barbell) ', 'Rest Timer', '', ''),
  row('2026-03-02 07:10:00', 'Push Day', 'lateral raise', 1, 8, 15),
  row('2026-03-04 18:30:00', 'Legs', 'Squat (Barbell)', 1, 50, 5),
  row('2026-03-04 18:30:00', 'Legs', 'Plank', 1, 0, 0),
  row('2026-03-06 06:00:00', 'Morning Workout', 'Pull Up', 1, 0, 8),
)

const plates = (types: readonly SessionType[]) => types.filter((t) => !t.archived)
const store = (days: Record<DateKey, DayLog> = {}, types: SessionType[] = [...DEFAULT_TYPES]): DayStore => ({
  version: 2,
  types,
  days,
  settings: { theme: 'system', splitChosen: true },
})
const exercises = (): Exercise[] => SEED_EXERCISES.map((e) => ({ ...e, types: [] }))
let n = 0
const ids = () => `x${n++}`
const NOW = 1_800_000_000_000

function choices(file: NonNullable<ReturnType<typeof readStrong>>, s: DayStore, perSide: string[] = []): Choices {
  return { plates: previewOf(file, s, exercises(), new Map()).plates, perSide: new Set(perSide) }
}

describe('reading the CSV', () => {
  it('handles quotes, commas and new lines inside quotes, doubled quotes and Windows line ends', () => {
    expect(parseCsv('a,"b,c","say ""hi""",\r\n"two\nlines",x,,\r\n')).toEqual([
      ['a', 'b,c', 'say "hi"', ''],
      ['two\nlines', 'x', '', ''],
    ])
  })

  it('reads semicolons and decimal commas too', () => {
    const text = 'Date;Workout Name;Exercise Name;Set Order;Weight;Reps\n2026-03-02 07:10:00;Push;Bench Press (Barbell);1;62,5;8\n'
    expect(readStrong(text)!.sessions[0].exercises[0].sets[0]).toMatchObject({ kg: 62.5, reps: 8 })
  })

  it('strips the BOM, trims exercise names and keeps only rows with a set number', () => {
    const file = readStrong(SAMPLE)!
    expect(file.sessions.map((s) => s.date)).toEqual(['2026-03-02', '2026-03-04', '2026-03-06'])
    const push = file.sessions[0]
    expect(push.workout).toBe('Push Day')
    expect(push.exercises.map((e) => e.name)).toEqual(['Bench Press (Barbell)', 'lateral raise'])
    expect(push.exercises[0].sets.map((s) => [s.kg, s.reps])).toEqual([
      [40, 8],
      [42.5, 8],
    ])
  })

  it('leaves out sets with no reps, such as a timed plank, and counts them', () => {
    const file = readStrong(SAMPLE)!
    expect(file.sessions[1].exercises.map((e) => e.name)).toEqual(['Squat (Barbell)'])
    expect(file.leftOut).toBe(1)
  })

  // Strong writes a workout left open for 1,000 hours or more as 1,024h 5m, without quotes,
  // so those rows have one field too many. Made-up rows in the export's own shape.
  const PLAIN_HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,RPE'
  it('reads a row whose duration has an unquoted thousands comma', () => {
    const file = readStrong(
      [
        PLAIN_HEAD,
        '2026-03-02 18:00:00,"Push",1,024h 5m,"Bench Press (Barbell)",1,40.0,8.0,0,0.0,',
        '2026-03-02 18:00:00,"Push",1,024h 5m,"Bench Press (Barbell)",2,42.5,6.0,0,0.0,',
        '2026-03-04 18:30:00,"Legs",45m,"Squat (Barbell)",1,50.0,5.0,0,0.0,',
        '2026-03-06 18:30:00,"Pull",12,345,678h 1m,"Pull Up",1,0,8.0,0,0.0,',
      ].join('\n'),
    )!
    expect(file.sessions.map((s) => [s.date, s.workout])).toEqual([
      ['2026-03-02', 'Push'],
      ['2026-03-04', 'Legs'],
      ['2026-03-06', 'Pull'],
    ])
    expect(file.sessions[0].exercises).toEqual([
      expect.objectContaining({ name: 'Bench Press (Barbell)', sets: [expect.objectContaining({ kg: 40, reps: 8 }), expect.objectContaining({ kg: 42.5, reps: 6 })] }),
    ])
    expect(file.sessions[2].exercises[0]).toMatchObject({ name: 'Pull Up', sets: [{ kg: 0, reps: 8 }] })
    expect(file.leftOut).toBe(0)
  })

  it('counts warm-up sets apart from the ones it can’t import, and ignores rest timers', () => {
    const file = readStrong(
      [
        PLAIN_HEAD,
        '2026-03-04 18:30:00,"Legs",45m,"Squat (Barbell)",W,20.0,10.0,0,0.0,',
        '2026-03-04 18:30:00,"Legs",45m,"Squat (Barbell)",1,50.0,5.0,0,0.0,',
        '2026-03-04 18:30:00,"Legs",45m,"Squat (Barbell)",Rest Timer,,,,90,',
        '2026-03-04 18:30:00,"Legs",45m,"Deadhang",1,0,0.0,0,60.0,',
      ].join('\n'),
    )!
    expect(file.sessions[0].exercises.map((e) => [e.name, e.sets.length])).toEqual([['Squat (Barbell)', 1]])
    expect(file.warmUps).toBe(1)
    expect(file.leftOut).toBe(1)
  })

  it('reads the date from its own digits, never through UTC', () => {
    const file = readStrong(csv(row('2026-03-29 00:30:00', 'A', 'Squat', 1, 50, 5)))!
    expect(file.sessions[0].date).toBe('2026-03-29')
    expect(new Date(file.sessions[0].at).getHours()).toBe(0)
  })

  it('refuses a file that is not a Strong export', () => {
    expect(readStrong('name,age\nJo,3\n')).toBeNull()
    expect(readStrong('')).toBeNull()
    expect(readStrong(csv())).toBeNull()
  })
})

describe('which plate a Strong workout goes to', () => {
  const gul = plates(DEFAULT_TYPES)
  const ppl = plates(SPLITS[1].plates)

  it('matches a plate by name first, ignoring case', () => {
    expect(plateFor('upper', gul)).toBe('upper')
    expect(plateFor('PULL', ppl)).toBe('pull')
  })

  it('then sends Push and Pull to a plate covering push or pull, and Legs to one covering legs', () => {
    expect(plateFor('Push Day', gul)).toBe('upper')
    expect(plateFor('Pull A', gul)).toBe('upper')
    expect(plateFor('Leg day', gul)).toBe('lower')
    expect(plateFor('Push A', ppl)).toBe('push')
    expect(plateFor('Legs 2', ppl)).toBe('legs')
  })

  it('sends anything else to a plate with no areas, or the first plate', () => {
    expect(plateFor('Morning Workout', gul)).toBe('gym')
    expect(plateFor('Morning Workout', ppl)).toBe('push')
    const own: SessionType[] = [{ id: 'p1', name: 'Arms', colour: 'purple', areas: [], archived: false }]
    expect(plateFor('Push Day', own)).toBe('p1')
  })
})

describe('the preview', () => {
  it('lists each workout name with its plate, and each barbell lift with an example weight', () => {
    const file = readStrong(SAMPLE)!
    const p = previewOf(file, store(), exercises(), new Map())
    expect(p.names).toEqual([
      { name: 'Push Day', count: 1 },
      { name: 'Legs', count: 1 },
      { name: 'Morning Workout', count: 1 },
    ])
    expect(p.plates).toEqual({ 'Push Day': 'upper', Legs: 'lower', 'Morning Workout': 'gym' })
    expect(p.barbell).toEqual([
      { name: 'Bench Press (Barbell)', example: 42.5 },
      { name: 'Squat (Barbell)', example: 50 },
    ])
    expect(isBarbell('Row (barbell)')).toBe(true)
    expect(isBarbell('Lateral Raise (Dumbbell)')).toBe(false)
    expect([p.first, p.last, p.days, p.sets, p.byHand]).toEqual(['2026-03-02', '2026-03-06', 3, 5, 0])
  })
})

describe('planning the import', () => {
  it('stores the total, or per side times two plus 20, as chosen for each barbell lift', () => {
    const file = readStrong(SAMPLE)!
    const s = store()
    const total = planImport(file, s, exercises(), new Map(), choices(file, s), NOW, ids)
    const perSide = planImport(file, s, exercises(), new Map(), choices(file, s, ['Bench Press (Barbell)']), NOW, ids)
    const bench = (p: typeof total) => p.workouts[0].items[0].sets.map((x) => x.kg)
    expect(bench(total)).toEqual([40, 42.5])
    expect(bench(perSide)).toEqual([100, 105])
    // Squat wasn't chosen, so it stays as the total.
    expect(perSide.workouts[1].items[0].sets[0].kg).toBe(50)
  })

  it("matches exercises by name ignoring case, makes the rest, and tags them with the day's plate", () => {
    const file = readStrong(SAMPLE)!
    const s = store()
    const p = planImport(file, s, exercises(), new Map(), choices(file, s), NOW, ids)
    const made = p.exercises.filter((e) => !SEED_EXERCISES.some((x) => x.id === e.id))
    expect(made.map((e) => e.name).sort()).toEqual(['Bench Press (Barbell)', 'Pull Up', 'Squat (Barbell)'])
    expect(made.every((e) => e.area === null && e.step === 2.5)).toBe(true)
    const lateral = p.exercises.find((e) => e.id === 'lateral-raise')!
    expect(lateral.types).toEqual(['upper'])
    expect(lateral.lastUsedAt).toBe(new Date(2026, 2, 2, 7, 10).getTime() + 2000)
    expect(p.workouts[0].items.map((i) => i.exerciseId)).toEqual([made.find((e) => e.name.startsWith('Bench'))!.id, 'lateral-raise'])
  })

  it('marks every imported day as from Strong, on the chosen plate', () => {
    const file = readStrong(SAMPLE)!
    const s = store()
    const c = choices(file, s)
    c.plates['Morning Workout'] = 'upper'
    const p = planImport(file, s, exercises(), new Map(), c, NOW, ids)
    expect(p.days).toEqual({
      '2026-03-02': { gym: 'upper', boulder: false, source: 'strong', updatedAt: NOW },
      '2026-03-04': { gym: 'lower', boulder: false, source: 'strong', updatedAt: NOW },
      '2026-03-06': { gym: 'upper', boulder: false, source: 'strong', updatedAt: NOW },
    })
  })

  it('puts two Strong workouts on one day into one, with each exercise once', () => {
    const file = readStrong(
      csv(
        row('2026-03-02 07:00:00', 'Push Day', 'Squat', 1, 60, 5),
        row('2026-03-02 18:00:00', 'Legs', 'Squat', 1, 70, 3),
        row('2026-03-02 18:00:00', 'Legs', 'Leg Press', 1, 100, 10),
      ),
    )!
    const s = store()
    const p = planImport(file, s, exercises(), new Map(), choices(file, s), NOW, ids)
    expect(p.workouts).toHaveLength(1)
    expect(p.workouts[0].items.map((i) => [i.exerciseId, i.sets.map((x) => x.kg)])).toEqual([
      ['squat', [60, 70]],
      ['leg-press', [100]],
    ])
    expect(p.days['2026-03-02'].gym).toBe('upper')
  })

  it('never touches a day logged by hand, even one with only bouldering', () => {
    const file = readStrong(SAMPLE)!
    const s = store({
      '2026-03-02': { gym: 'lower', boulder: false, source: 'manual', updatedAt: 5 },
      '2026-03-04': { gym: null, boulder: true, source: 'manual', updatedAt: 5 },
    })
    const p = planImport(file, s, exercises(), new Map([['2026-03-02', 5]]), choices(file, s), NOW, ids)
    expect(Object.keys(p.days)).toEqual(['2026-03-06'])
    expect(p.workouts.map((w) => w.date)).toEqual(['2026-03-06'])
    expect(p.byHand).toEqual(['2026-03-02', '2026-03-04'])
    expect(previewOf(file, s, exercises(), new Map([['2026-03-02', 5]])).byHand).toBe(2)
  })

  it('replaces a day from an earlier Strong import, unless its sets were changed by hand since', () => {
    const file = readStrong(SAMPLE)!
    const strong = (at: number): DayLog => ({ gym: 'upper', boulder: false, source: 'strong', updatedAt: at })
    const s = store({ '2026-03-02': strong(100), '2026-03-04': strong(100) })
    // 03-02's workout was written by the import; 03-04's was edited in Rok afterwards.
    const saved = new Map([
      ['2026-03-02', 100],
      ['2026-03-04', 250],
    ])
    const p = planImport(file, s, exercises(), saved, choices(file, s), NOW, ids)
    expect(Object.keys(p.days).sort()).toEqual(['2026-03-02', '2026-03-06'])
    expect(p.byHand).toEqual(['2026-03-04'])
    expect(p.replacing).toBe(1)
  })

  it('gives the same sets the same ids each time, so importing twice changes nothing', () => {
    const file = readStrong(SAMPLE)!
    const s = store()
    const a = planImport(file, s, exercises(), new Map(), choices(file, s), NOW, ids)
    const b = planImport(file, s, [...exercises(), ...a.exercises.filter((e) => e.id.startsWith('x'))], new Map(), choices(file, s), NOW, ids)
    expect(b.workouts).toEqual(a.workouts)
  })
})
