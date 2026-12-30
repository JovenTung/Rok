// Data shapes from PRD §6. The session type lives only on the day,
// as the id of one of the user's plates.
export type DateKey = string // local date, 'YYYY-MM-DD'
export type ThemeSetting = 'system' | 'light' | 'dark'
export type PlateColour = 'blue' | 'red' | 'yellow' | 'purple' | 'pink'
export type Area = 'push' | 'pull' | 'legs' | 'core'

export interface SessionType {
  id: string // never changes, never shown
  name: string
  colour: PlateColour
  areas: Area[] // which exercises to suggest; empty means all of them
  archived: boolean
}

export interface DayLog {
  gym: string | null // a SessionType id
  boulder: boolean
  source: 'manual' | 'strong'
  updatedAt: number
}

export interface DayStore {
  version: 2
  types: SessionType[] // the order here is the order in the tray
  days: Record<DateKey, DayLog>
  /** `name` is the optional name on the profile. */
  settings: { theme: ThemeSetting; splitChosen: boolean; name?: string }
}

// IndexedDB (PRD §6). The workout has no session type: that lives on the day.
export interface Exercise {
  id: string
  name: string
  types: string[] // SessionType ids it has been tagged with or logged under
  area: Area | null // chart colour and suggestions; null when the user created it
  step: number // kilograms per tap, 2.5 by default
  lastUsedAt: number | null
  /** Hidden from lists and suggestions; sets already logged stay in their workouts. */
  deleted?: true
}
export interface SetEntry {
  id: string
  kg: number // total lifted, bar included; one dumbbell for dumbbells; 0 is body weight
  reps: number
  at: number
}
export interface WorkoutItem {
  exerciseId: string
  sets: SetEntry[]
}
export interface Workout {
  date: DateKey // primary key
  items: WorkoutItem[]
  updatedAt: number
}
/** The heaviest set (at least one rep) per exercise per day: what progress reads. */
export interface TopSet {
  exerciseId: string
  date: DateKey
  kg: number
  reps: number
}
/** Per day: [exercises with sets, sets]. A cache of IndexedDB for the first frame. */
export type SetCounts = Record<DateKey, [number, number]>
