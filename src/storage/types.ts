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
  /** Online backup bookkeeping, saved in the same write as the days so a change and its note can't come apart. */
  sync?: DaySync
}

/** What the online backup needs to keep next to the days. Never part of a backup file. */
export interface DaySync {
  /** Changes not yet backed up: 'day:YYYY-MM-DD', 'plates' or 'name', to the stamp of the latest change. */
  outbox: Record<string, number>
  /** When the plates last changed on this phone. */
  platesAt?: number
  /** The account this phone's training belongs to, once merged with it. Kept after signing out. */
  owner?: string
  /** That account's email. Kept after signing out, so the same person signing in again is recognised. */
  email?: string
  /** Signed in to `owner`: backing up. Off after signing out; still on when the sign-in ends by itself. */
  signedIn?: boolean
  /** The last synced_at received, exactly as the server sent it. */
  cursors?: { days?: string; plates?: string }
  /** When a sync last finished. */
  backedUpAt?: number
  /** The newest change time received from online: every change here is stamped later than it. */
  seen?: number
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
  /** When it last changed on any phone; missing on exercises from before sync. */
  updatedAt?: number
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
