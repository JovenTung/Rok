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
 * What the dock offers for the next set: the previous set in this workout; for the
 * first set, the first set from last time; with no history, 20 kg × 10 (body weight
 * for bodyweight exercises).
 */
export function nextSet(sets: SetEntry[], last: Last | null, exerciseId: string): Aim {
  const prev = sets[sets.length - 1] ?? last?.sets[0]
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

/** "Last 22.5 kg × 10, 9, 9": the heaviest weight last time and the reps done at it. */
export function lastText(last: Last | null): string {
  if (!last || last.sets.length === 0) return 'First time'
  const top = Math.max(...last.sets.map((s) => s.kg))
  const reps = last.sets.filter((s) => s.kg === top).map((s) => s.reps)
  return `Last ${kgText(top)} × ${reps.join(', ')}`
}

/** "New best, 62.5 kg" when today's top set beats every earlier day. Never on a first time. */
export function bestText(sets: readonly Aim[], bestBefore: number | null): string | null {
  const top = topSetOf(sets)
  return top && bestBefore !== null && top.kg > bestBefore ? `New best, ${kgText(top.kg)}` : null
}

export function setLabel(exercise: string, index: number, s: Aim): string {
  const weight = s.kg === 0 ? 'body weight' : `${formatKg(s.kg)} kilograms`
  return `${exercise} set ${index + 1}, ${weight}, ${plural(s.reps, 'rep')}`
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
