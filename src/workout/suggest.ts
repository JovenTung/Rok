import type { Area, Exercise } from '../storage/types'

// What the Add exercise sheet lists (PRD F6).

export const MAX_EXERCISE_NAME = 40

export type Suggestion = { kind: 'exercise'; exercise: Exercise } | { kind: 'create'; name: string }

/** Trimmed, single spaces, a capital first letter, at most 40 characters. */
export function cleanName(text: string): string {
  const s = text.trim().replace(/\s+/g, ' ').slice(0, MAX_EXERCISE_NAME).trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name)
const byRecent = (a: Exercise, b: Exercise) => (b.lastUsedAt ?? -1) - (a.lastUsedAt ?? -1) || byName(a, b)

/**
 * Exercises logged under this plate, most recent first; then ones whose area fits the
 * plate's areas, A to Z (a plate with no areas fits everything); everything else only
 * shows up while searching. A search that matches no name exactly offers to create it.
 */
export function suggestions(
  exercises: readonly Exercise[],
  plate: { id: string; areas: readonly Area[] } | null,
  inWorkout: ReadonlySet<string>,
  query: string,
): Suggestion[] {
  const name = cleanName(query)
  const q = name.toLowerCase()
  const fits = (e: Exercise) => !plate || plate.areas.length === 0 || (e.area !== null && plate.areas.includes(e.area))
  const logged: Exercise[] = []
  const fitting: Exercise[] = []
  const rest: Exercise[] = []
  for (const e of exercises) {
    if (e.deleted || inWorkout.has(e.id)) continue
    if (q && !e.name.toLowerCase().includes(q)) continue
    if (plate && e.types.includes(plate.id)) logged.push(e)
    else if (fits(e)) fitting.push(e)
    else if (q) rest.push(e)
  }
  const out: Suggestion[] = [...logged.sort(byRecent), ...fitting.sort(byName), ...rest.sort(byName)].map((exercise) => ({
    kind: 'exercise' as const,
    exercise,
  }))
  // A deleted exercise's name is offered as new: making it brings the old one back.
  if (q && !exercises.some((e) => !e.deleted && e.name.toLowerCase() === q)) out.push({ kind: 'create', name })
  return out
}
