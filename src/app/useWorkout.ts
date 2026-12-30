import { useCallback, useEffect, useRef, useState } from 'react'
import { repository } from '../storage/repository'
import type { DateKey } from '../storage/types'

// Opens and closes the workout screen (PRD F5 and §5). Its code and the database load
// after home's first paint, and the selected day is got ready ahead of the tap, so the
// screen opens full in the frame of the tap. Back (button, gesture or browser) closes it.

type Mod = typeof import('../workout/WorkoutScreen')
type Prepared = Awaited<ReturnType<Mod['prepare']>>

let mod: Mod | null = null
let loading: Promise<Mod> | null = null
const load = () =>
  (loading ??= import('../workout/WorkoutScreen').then(
    (m) => (mod = m),
    (err) => {
      // Try again on the next tap (say the network dropped before it was cached).
      loading = null
      throw err
    },
  ))

const ENTRY = 'workout'
const atWorkoutEntry = () => (history.state as { rok?: unknown } | null)?.rok === ENTRY

export interface Shown {
  key: number
  data: Prepared
  open: boolean
  instant: boolean
}

export function useWorkout(selected: DateKey, prepareNow: boolean, onReopen: (date: DateKey) => void) {
  const repo = repository()
  const [ready, setReady] = useState<Mod | null>(mod)
  const [shown, setShown] = useState<Shown | null>(null)
  const isOpen = useRef(false)
  const waiting = useRef<DateKey | null>(null)
  const opened = useRef(0)

  const show = useCallback(
    (data: Prepared, instant: boolean) => {
      if (isOpen.current) return
      isOpen.current = true
      repo.markOpen(data.date, Date.now())
      if (!atWorkoutEntry()) history.pushState({ rok: ENTRY }, '')
      setShown({ key: ++opened.current, data, open: true, instant })
    },
    [repo],
  )

  const close = useCallback(() => {
    waiting.current = null
    if (!isOpen.current) return
    isOpen.current = false
    repo.clearOpen()
    setShown((s) => s && { ...s, open: false })
  }, [repo])

  // After the first paint: load the code, open the database, and reopen a workout the
  // phone closed mid-session (within 3 hours), without sliding it in.
  useEffect(() => {
    let live = true
    const date = repo.openOnLaunch(Date.now())
    if (date && repo.getDays().days[date]?.gym) {
      onReopen(date)
      load()
        .then((m) => m.prepare(date))
        .then((data) => live && show(data, true), (err) => console.warn('Rok: could not reopen the workout', err))
    } else {
      repo.clearOpen()
      if (atWorkoutEntry()) history.replaceState(null, '')
    }
    const raf = requestAnimationFrame(() =>
      setTimeout(() => load().then((m) => live && setReady(m), (err) => console.warn('Rok: could not load the workout screen', err))),
    )
    return () => {
      live = false
      cancelAnimationFrame(raf)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPop = () => {
      if (atWorkoutEntry()) {
        // Forward onto an old workout entry: stay on home.
        if (!isOpen.current) history.replaceState(null, '')
      } else close()
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [close])

  // A workout still loading for a day that's no longer selected doesn't open.
  useEffect(() => {
    if (waiting.current !== selected) waiting.current = null
  }, [selected])

  // Get the selected day ready: 150 ms after a new day is picked (it may be passed over),
  // straight away when the same day changes, such as on coming back from its workout.
  const preparedFor = useRef<DateKey | null>(null)
  useEffect(() => {
    if (!ready || !prepareNow || isOpen.current) return
    const delay = preparedFor.current === selected ? 0 : 150
    const t = setTimeout(() => {
      preparedFor.current = selected
      ready.prepare(selected).catch(() => {})
    }, delay)
    return () => clearTimeout(t)
  })

  const open = () => openDate(selected)

  /** Opens a day's workout, the selected one or (from an exercise's sessions) any other. */
  const openDate = (date: DateKey) => {
    if (isOpen.current) return
    const now = mod?.preparedNow(date)
    if (now) return show(now, false)
    // Not ready yet (the app has only just started, or the day just changed).
    waiting.current = date
    load()
      .then((m) => m.prepare(date))
      .then(
        (data) => {
          if (waiting.current !== date) return
          waiting.current = null
          show(data, false)
        },
        (err) => console.warn('Rok: could not open the workout', err),
      )
  }

  const back = () => {
    if (atWorkoutEntry()) history.back()
    else close()
  }

  const Screen = mod?.WorkoutScreen ?? null
  return { shown, Screen, open, openDate, back }
}
