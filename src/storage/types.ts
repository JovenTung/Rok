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
  settings: { theme: ThemeSetting; splitChosen: boolean }
}
