import type { Repository } from '../storage/repository'
import type { Exercise, Workout } from '../storage/types'
import type { WorkoutStore } from '../storage/workouts'
import type { LocalSide, Pending } from './engine'
import { dayFrom, dayRow, exerciseFrom, exerciseRow, platesFrom, platesRow, workoutFrom, workoutRow } from './rows'

// The phone's side of a sync: the outbox and records from the repository (days, plates)
// and the workout store (workouts, exercises), turned into rows, and received rows turned
// back into records. The name goes with the account, not as a row (see account.ts).

/** The database refuses rows bigger than these (see the SQL); such a row waits rather than block the rest. */
const LIMITS = { items: 100_000, data: 4_000, types: 20_000 }
const fits = (value: unknown, max: number) => JSON.stringify(value).length <= max

export function localSide(repo: Repository, store: WorkoutStore): LocalSide {
  return {
    async pending() {
      const days = repo.getDays()
      const out: Pending[] = []
      for (const [key, at] of Object.entries(days.sync?.outbox ?? {})) {
        if (key.startsWith('day:')) {
          const date = key.slice(4)
          out.push({ table: 'days', key, at, row: dayRow(date, days.days[date], at) })
        } else if (key === 'plates' && fits(days.types, LIMITS.types)) {
          out.push({ table: 'plates', key, at, row: platesRow(days.types, days.sync?.platesAt ?? at) })
        }
      }
      for (const w of await store.pending()) {
        if (w.key.startsWith('workout:')) {
          const workout = w.record as Workout | undefined
          if (!workout || fits(workout.items, LIMITS.items)) out.push({ table: 'workouts', key: w.key, at: w.at, row: workoutRow(w.key.slice(8), workout, w.changedAt ?? w.at) })
        } else if (w.record) {
          const row = exerciseRow(w.record as Exercise)
          if (fits(row.data, LIMITS.data)) out.push({ table: 'exercises', key: w.key, at: w.at, row })
        }
      }
      for (const p of out) if (!p.row) console.warn('Rok: nothing to send for', p.key)
      return out
    },

    async settle(sent) {
      repo.settleOutbox(sent.filter((p) => p.table === 'days' || p.table === 'plates'))
      await store.settle(sent.filter((p) => p.table === 'workouts' || p.table === 'exercises'))
    },

    async cursor(table) {
      if (table === 'days' || table === 'plates') return repo.getDays().sync?.cursors?.[table] ?? null
      return store.cursor(table)
    },

    async apply(table, rows, cursor) {
      if (table === 'plates') repo.applyRemotePlates(platesFrom(rows[rows.length - 1]), cursor)
      else if (table === 'days') repo.applyRemoteDays(rows.map(dayFrom).filter((r) => r !== null), cursor)
      else if (table === 'workouts') await repo.applyRemoteWorkouts(rows.map(workoutFrom).filter((r) => r !== null), cursor)
      else await repo.applyRemoteExercises(rows.map(exerciseFrom).filter((e) => e !== null), cursor)
    },
  }
}
