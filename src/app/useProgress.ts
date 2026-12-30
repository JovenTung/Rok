import { useCallback, useEffect, useRef, useState } from 'react'

// Opens and closes the Progress screen (PRD F8, F9, §5). Its code loads and a year of top
// sets is read after home's first paint, and read again after a workout changes, so the
// screen opens full in the frame of the tap. Back (button, gesture or browser) closes it.

type Mod = typeof import('../progress/ProgressScreen')
type Data = Awaited<ReturnType<Mod['prepare']>>

let mod: Mod | null = null
let loading: Promise<Mod> | null = null
const load = () =>
  (loading ??= import('../progress/ProgressScreen').then(
    (m) => (mod = m),
    (err) => {
      loading = null
      throw err
    },
  ))

const ENTRY = 'progress'
const atEntry = () => (history.state as { rok?: unknown } | null)?.rok === ENTRY
const warn = (what: string) => (err: unknown) => console.warn(`Rok: could not ${what}`, err)

export interface ProgressShown {
  key: number
  data: Data
  open: boolean
  /** The lift it opens on, when opened from an exercise. */
  initial?: string
}

export function useProgress() {
  const [shown, setShown] = useState<ProgressShown | null>(null)
  const isOpen = useRef(false)
  const opened = useRef(0)
  const waiting = useRef(false)

  const show = useCallback((data: Data, initial?: string) => {
    if (isOpen.current) return
    isOpen.current = true
    if (!atEntry()) history.pushState({ rok: ENTRY }, '')
    setShown({ key: ++opened.current, data, open: true, initial })
  }, [])

  const close = useCallback(() => {
    waiting.current = false
    if (!isOpen.current) return
    isOpen.current = false
    setShown((s) => s && { ...s, open: false })
  }, [])

  // After the first paint: load the code and read the data.
  useEffect(() => {
    if (atEntry()) history.replaceState(null, '')
    const raf = requestAnimationFrame(() => setTimeout(() => load().then((m) => m.prepare()).catch(warn('get Progress ready'))))
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (atEntry()) {
        if (!isOpen.current) history.replaceState(null, '')
      } else close()
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [close])

  /** Reads again in the background if a workout changed (say on coming back from one). */
  const refresh = useCallback(() => {
    if (mod && !mod.preparedNow()) mod.prepare().catch(warn('get Progress ready'))
  }, [])

  const open = (initial?: string) => {
    if (isOpen.current) return
    const now = mod?.preparedNow()
    if (now) return show(now, initial)
    waiting.current = true
    load()
      .then((m) => m.prepare())
      .then((data) => {
        if (!waiting.current) return
        waiting.current = false
        show(data, initial)
      }, warn('open Progress'))
  }

  const back = () => {
    if (atEntry()) history.back()
    else close()
  }

  const Screen = mod?.ProgressScreen ?? null
  return { shown, Screen, open, back, refresh }
}
