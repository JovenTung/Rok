import type { Workout } from '../storage/types'

// Tiny on purpose: the home screen's tray uses these, so they ship in the first chunk.

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** [exercises with sets, sets]. */
export function countsOf(w: Workout | null): [number, number] {
  let used = 0
  let sets = 0
  for (const item of w?.items ?? []) {
    if (item.sets.length) used++
    sets += item.sets.length
  }
  return [used, sets]
}

export function ctaText([used, sets]: readonly [number, number]): string {
  return `${plural(used, 'exercise')}, ${plural(sets, 'set')}`
}
