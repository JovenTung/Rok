import { BODYWEIGHT } from '../storage/seedExercises'
import type { DateKey, DayLog, SetCounts, SetEntry } from '../storage/types'
import { plural } from './counts'

export { countsOf, ctaText } from './counts'

// The workout rules from PRD §2, kept pure so they can be tested without IndexedDB.

/** One exercise's sets from the most recent earlier workout that has it. */
export interface Last {
  date: DateKey
  sets: SetEntry[]
}

export interface Aim {
  kg: number
  reps: number
}

/**
 * What the dock offers for the next set (PRD-next Part 3). Last time's sets wait as
 * grey plates; the next one to fill gives its reps, and its weight too unless the set
 * just logged differs in weight from last time's, which keeps today's weight. Past the
 * last grey plate, the previous set again. With no history, 20 kg × 10 (body weight for
 * bodyweight exercises).
 */
export function nextSet(sets: readonly Aim[], last: Last | null, exerciseId: string): Aim {
  const n = sets.length
  const ghost = last?.sets[n]
  const prev = sets[n - 1]
  if (ghost) {
    const kg = prev && prev.kg !== last!.sets[n - 1].kg ? prev.kg : ghost.kg
    return { kg, reps: ghost.reps }
  }
  if (prev) return { kg: prev.kg, reps: prev.reps }
  return { kg: BODYWEIGHT.has(exerciseId) ? 0 : 20, reps: 10 }
}

/** The heaviest set with at least one rep; the same weight with more reps wins. */
export function topSetOf(sets: readonly Aim[]): Aim | null {
  let top: Aim | null = null
  for (const s of sets) {
    if (s.reps < 1) continue
    if (!top || s.kg > top.kg || (s.kg === top.kg && s.reps > top.reps)) top = { kg: s.kg, reps: s.reps }
  }
  return top
}

/** 62.5, 60, 1.25; 0 is body weight. */
export function formatKg(kg: number): string {
  return kg === 0 ? 'Body' : String(Math.round(kg * 100) / 100)
}

/** "62.5 kg", or "Body" for body weight. */
export function kgText(kg: number): string {
  return kg === 0 ? 'Body' : `${formatKg(kg)} kg`
}

/** "New best, 62.5 kg" when today's top set beats every earlier day. Never on a first time. */
export function bestText(sets: readonly Aim[], bestBefore: number | null): string | null {
  const top = topSetOf(sets)
  return top && bestBefore !== null && top.kg > bestBefore ? `New best, ${kgText(top.kg)}` : null
}

/**
 * The note at the right of an exercise: "New best, 62.5 kg", or "First time" when it has
 * no last time. `undefined` means last time is still loading, so nothing shows yet.
 */
export function noteText(sets: readonly Aim[], last: Last | null | undefined, bestBefore: number | null | undefined): string | null {
  return bestText(sets, bestBefore ?? null) ?? (last === null ? 'First time' : null)
}

const spoken = (s: Aim) => `${s.kg === 0 ? 'body weight' : `${formatKg(s.kg)} kilograms`}, ${plural(s.reps, 'rep')}`

export function setLabel(exercise: string, index: number, s: Aim): string {
  return `${exercise} set ${index + 1}, ${spoken(s)}`
}

/** "Bench press, last time set 2, 60 kilograms, 8 reps, not logged yet" */
export function ghostLabel(exercise: string, index: number, s: Aim): string {
  return `${exercise}, last time set ${index + 1}, ${spoken(s)}, not logged yet`
}

/**
 * Where a new workout takes its exercises from: earlier days on the same plate that
 * have sets, most recent first. The caller uses the first one whose workout loads.
 */
export function startingFrom(days: Record<DateKey, DayLog>, counts: SetCounts, date: DateKey, plateId: string): DateKey[] {
  return Object.keys(days)
    .filter((k) => k < date && days[k].gym === plateId && (counts[k]?.[1] ?? 0) > 0)
    .sort()
    .reverse()
}
