import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import type { DateKey } from '../storage/types'

// The screens that open from the profile (PRD-next Part 4): Profile, Exercises, one
// exercise and Privacy. Each one's code loads only when it's opened (the service worker
// has already cached it), then it slides in over the one before. Every screen has a
// history entry, so Back (button, gesture or browser) closes the top one.

export type ScreenKind = 'profile' | 'exercises' | 'exercise' | 'privacy'

/** What a screen can ask of the app. */
export interface ScreenNav {
  push(kind: ScreenKind, arg?: string): void
  back(): void
  openWorkout(date: DateKey): void
  openChart(exerciseId: string): void
  openPlates(): void
}

export interface ScreenProps<D = unknown> {
  open: boolean
  /** Another screen is over it. */
  covered: boolean
  /** A sheet from the app (such as Your plates) is over it. */
  blocked: boolean
  arg?: string
  data: D
  nav: ScreenNav
}

interface ScreenModule {
  // Each screen's own props narrow `data`; the module and its prepare() agree on it.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Screen: ComponentType<ScreenProps<any>>
  /** Reads what the screen shows first, so it opens full rather than filling in. */
  prepare?: (arg?: string) => Promise<unknown>
}

const LOADERS: Record<ScreenKind, () => Promise<ScreenModule>> = {
  profile: () => import('../profile/ProfileScreen'),
  exercises: () => import('../exercises/ExercisesScreen'),
  exercise: () => import('../exercises/ExerciseScreen'),
  privacy: () => import('../privacy/PrivacyScreen'),
}

interface Entry {
  key: number
  kind: ScreenKind
  arg?: string
  data: unknown
  Screen: ScreenModule['Screen']
  open: boolean
}

const ENTRY = 'screen'
type State = { rok?: unknown; depth?: unknown } | null
const state = () => history.state as State
/** How many screens the current history entry has open. Workout and Progress entries don't say. */
const depthHere = (): number | null => {
  const s = state()
  if (s?.rok === ENTRY && typeof s.depth === 'number') return s.depth
  return s?.rok ? null : 0
}

export function useScreens(nav: Omit<ScreenNav, 'push' | 'back'>) {
  const [list, setList] = useState<Entry[]>([])
  const live = useRef<Entry[]>([])
  const loading = useRef(false)
  const keys = useRef(0)
  const navRef = useRef(nav)
  navRef.current = nav

  /** Slides away every screen above `depth`, and lets go of them once they're out of sight. */
  const closeTo = useCallback((depth: number) => {
    if (depth >= live.current.length) return
    const gone = new Set(live.current.slice(depth))
    live.current = live.current.slice(0, depth)
    setList((l) => l.map((e) => (gone.has(e) ? { ...e, open: false } : e)))
    setTimeout(() => setList((l) => l.filter((e) => e.open || ![...gone].some((g) => g.key === e.key))), 600)
  }, [])

  useEffect(() => {
    // A reload drops the screens, so a leftover entry means nothing now.
    if (state()?.rok === ENTRY) history.replaceState(null, '')
    const onPop = () => {
      const depth = depthHere()
      if (depth === null) return
      if (depth > live.current.length) history.replaceState(live.current.length ? { rok: ENTRY, depth: live.current.length } : null, '')
      else closeTo(depth)
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [closeTo])

  const push = useCallback((kind: ScreenKind, arg?: string) => {
    if (loading.current) return
    loading.current = true
    LOADERS[kind]()
      .then(async (m) => ({ m, data: m.prepare ? await m.prepare(arg) : undefined }))
      .then(
        ({ m, data }) => {
          loading.current = false
          const depth = live.current.length + 1
          history.pushState({ rok: ENTRY, depth }, '', kind === 'privacy' ? '/privacy' : undefined)
          const e: Entry = { key: ++keys.current, kind, arg, data, Screen: m.Screen, open: true }
          live.current = [...live.current, e]
          setList((l) => [...l, e])
        },
        (err) => {
          loading.current = false
          console.warn(`Rok: could not open ${kind}`, err)
        },
      )
  }, [])

  const back = useCallback(() => {
    if (!live.current.length) return
    if (depthHere() === live.current.length) history.back()
    else closeTo(live.current.length - 1)
  }, [closeTo])

  const screenNav: ScreenNav = {
    push,
    back,
    openWorkout: (date) => navRef.current.openWorkout(date),
    openChart: (id) => navRef.current.openChart(id),
    openPlates: () => navRef.current.openPlates(),
  }

  return { list, open: list.some((e) => e.open), push, back, nav: screenNav }
}
