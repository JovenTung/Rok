import type { Area, Exercise } from './types'

// The exercises Rok ships with, written to IndexedDB when the database is first made.
// Ids are fixed so later versions can find them. Names follow the design screens.

const seed = (id: string, name: string, area: Area, step = 2.5): Exercise => ({
  id,
  name,
  types: [],
  area,
  step,
  lastUsedAt: null,
})

export const SEED_EXERCISES: readonly Exercise[] = [
  seed('bench-press', 'Bench press', 'push'),
  seed('incline-bench-press', 'Incline bench press', 'push'),
  seed('incline-dumbbell-press', 'Incline dumbbell press', 'push'),
  seed('dumbbell-bench-press', 'Dumbbell bench press', 'push'),
  seed('overhead-press', 'Overhead press', 'push'),
  seed('dumbbell-shoulder-press', 'Dumbbell shoulder press', 'push'),
  seed('lateral-raise', 'Lateral raise', 'push', 1),
  seed('chest-fly', 'Chest fly', 'push'),
  seed('dips', 'Dips', 'push'),
  seed('push-up', 'Push-up', 'push'),
  seed('triceps-pushdown', 'Triceps pushdown', 'push'),
  seed('skull-crusher', 'Skull crusher', 'push'),
  seed('overhead-triceps-extension', 'Overhead triceps extension', 'push'),

  seed('pull-up', 'Pull-up', 'pull'),
  seed('chin-up', 'Chin-up', 'pull'),
  seed('lat-pulldown', 'Lat pulldown', 'pull'),
  seed('barbell-row', 'Barbell row', 'pull'),
  seed('dumbbell-row', 'Dumbbell row', 'pull'),
  seed('cable-row', 'Cable row', 'pull'),
  seed('face-pull', 'Face pull', 'pull'),
  seed('rear-delt-fly', 'Rear delt fly', 'pull', 1),
  seed('biceps-curl', 'Biceps curl', 'pull'),
  seed('hammer-curl', 'Hammer curl', 'pull'),
  seed('preacher-curl', 'Preacher curl', 'pull'),
  seed('shrug', 'Shrug', 'pull'),

  seed('squat', 'Squat', 'legs'),
  seed('front-squat', 'Front squat', 'legs'),
  seed('leg-press', 'Leg press', 'legs'),
  seed('romanian-deadlift', 'Romanian deadlift', 'legs'),
  seed('deadlift', 'Deadlift', 'legs'),
  seed('bulgarian-split-squat', 'Bulgarian split squat', 'legs'),
  seed('lunge', 'Lunge', 'legs'),
  seed('leg-extension', 'Leg extension', 'legs'),
  seed('leg-curl', 'Leg curl', 'legs'),
  seed('hip-thrust', 'Hip thrust', 'legs'),
  seed('calf-raise', 'Calf raise', 'legs'),
  seed('goblet-squat', 'Goblet squat', 'legs'),

  seed('hanging-leg-raise', 'Hanging leg raise', 'core'),
  seed('cable-crunch', 'Cable crunch', 'core'),
  seed('ab-wheel', 'Ab wheel', 'core'),
  seed('russian-twist', 'Russian twist', 'core'),
  seed('sit-up', 'Sit-up', 'core'),
]

/** Exercises whose very first set starts at body weight (0 kg) instead of 20 kg. */
export const BODYWEIGHT: ReadonlySet<string> = new Set(['pull-up', 'chin-up', 'dips', 'push-up', 'hanging-leg-raise', 'ab-wheel', 'sit-up'])
