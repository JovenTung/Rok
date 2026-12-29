// Data shapes from PRD §6. The session type lives only on the day.
export type GymType = 'gym' | 'upper' | 'lower'
export type DateKey = string // local date, 'YYYY-MM-DD'
export type ThemeSetting = 'system' | 'light' | 'dark'

export interface DayLog {
  gym: GymType | null
  boulder: boolean
  source: 'manual' | 'strong'
  updatedAt: number
}

export interface DayStore {
  version: 1
  days: Record<DateKey, DayLog>
  settings: { theme: ThemeSetting }
}
