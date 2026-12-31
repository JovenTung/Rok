import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { EASE, cancel, play } from '../app/animate'
import { shortDayName } from '../calendar/monthMath'
import { plateLookup } from '../storage/plates'
import { repository } from '../storage/repository'
import { stamp } from '../storage/stamp'
import type { Exercise, Workout } from '../storage/types'
import { holdToDrag } from './drag'
import { addExercise, deleteSet, editSet, logSet, moveExercise, pruneEmpty, removeExercise, restoreItem, restoreSet } from './edits'
import { ExerciseOptions } from './ExerciseOptions'
import { ExerciseSheet } from './ExerciseSheet'
import { ghostLabel, kgText, nextSet, noteText, setLabel, type Aim } from './prefill'
import { forget, history, workoutStore, type Prepared } from './session'
import { SetDock } from './SetDock'

export { prepare, preparedNow } from './session'

const UNDO_MS = 5000
const newSetId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

const Plus = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

interface Target {
  ex: string | null
  /** The finished set loaded in the dock, or -1 for the next set. */
  set: number
}

/** Where to pick up: the exercise with the most recent set, otherwise the first. */
function startTarget(w: Workout): Target {
  let ex = w.items[0]?.exerciseId ?? null
  let at = -1
  for (const i of w.items) for (const s of i.sets) if (s.at > at) [at, ex] = [s.at, i.exerciseId]
  return { ex, set: -1 }
}

interface Props {
  data: Prepared
  open: boolean
  /** Shown without sliding in: the app was reopened onto a workout. */
  instant: boolean
  onBack: () => void
  /** Opened from an exercise's sessions, Back goes there. */
  backLabel?: string
}

/**
 * One day's workout (PRD F5). Every change shows in the same frame and is written to
 * IndexedDB straight away, so leaving, locking the phone or the app being killed
 * loses nothing. The workout keeps the date it was opened on, even past midnight.
 */
export function WorkoutScreen({ data, open, instant, onBack, backLabel = 'Back to calendar' }: Props) {
  const repo = repository()
  const store = workoutStore()
  const days = useSyncExternalStore(repo.subscribe, repo.getDays)
  const date = data.date
  const plateId = days.days[date]?.gym ?? data.plateId
  const lookup = useMemo(() => plateLookup(days.types), [days.types])
  const plate = lookup(plateId)
  const type = days.types.find((t) => t.id === plateId) ?? null

  const [w, setW] = useState(data.workout)
  const cur = useRef(data.workout)
  const saved = useRef(data.saved)
  const [last, setLast] = useState(data.last)
  const [best, setBest] = useState(data.best)
  const lastNow = useRef(last)
  lastNow.current = last
  const [, bump] = useReducer((n: number) => n + 1, 0)

  const aimFor = (ex: string | null, wk: Workout = cur.current): Aim => {
    if (!ex) return { kg: 20, reps: 10 }
    const item = wk.items.find((i) => i.exerciseId === ex)
    return nextSet(item?.sets ?? [], lastNow.current.get(ex) ?? null, ex)
  }

  const [target, setTargetState] = useState<Target>(() => startTarget(data.workout))
  const targetNow = useRef(target)
  const [aim, setAimState] = useState<Aim>(() => aimFor(startTarget(data.workout).ex))
  /** The dock was changed by hand since the target was picked. */
  const typed = useRef(false)
  const setTarget = (t: Target) => {
    targetNow.current = t
    setTargetState(t)
  }
  const choose = (ex: string | null, wk: Workout = cur.current) => {
    setTarget({ ex, set: -1 })
    setAimState(aimFor(ex, wk))
    typed.current = false
  }

  const [picking, setPicking] = useState(data.workout.items.length === 0)
  const [options, setOptions] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)

  // Slides in from the right as it appears; leaving is a CSS transition (workout.css).
  // Focus moves in with it, unless the Add exercise sheet opens and takes it.
  useLayoutEffect(() => {
    const el = root.current!
    if (!picking) el.focus({ preventScroll: true })
    if (!instant) play(el, [{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 500, easing: EASE })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undo])

  /** Shows a change at once and starts writing it in the same tap. */
  const commit = (edit: Workout, changed: readonly string[]) => {
    // On the app's clock: later than every change received, even if this phone's clock is behind.
    const next = { ...edit, updatedAt: stamp(edit.updatedAt) }
    cur.current = next
    setW(next)
    saved.current = true
    forget()
    repo.markOpen(date, Date.now())
    const plateNow = repo.getDays().days[date]?.gym ?? data.plateId
    repo.saveWorkout(next, plateNow, changed).catch((err) => console.warn('Rok: could not save the workout', err))
  }

  // Leaving: exercises with no sets are not kept, and an empty workout is not kept at all.
  // The tidy-up counts from the last edit, not from now, so it never beats a later change
  // made on another phone. Then whatever arrived from online while this was open is applied.
  useEffect(() => {
    if (open) return
    if (root.current) cancel(root.current)
    if (saved.current) {
      const was = cur.current
      const kept = pruneEmpty(was)
      if (kept.items.length === 0) void repo.removeWorkout(date, was.updatedAt)
      else if (kept !== was) {
        const plateNow = repo.getDays().days[date]?.gym ?? data.plateId
        void repo.saveWorkout(kept, plateNow, was.items.filter((i) => !i.sets.length).map((i) => i.exerciseId))
      }
      cur.current = kept
      forget()
    }
    repo.releaseHeld(date).catch((err) => console.warn('Rok: could not apply what arrived for this workout', err))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const showUndo = (text: string, run: () => void) => setUndo({ text, run })

  const fetchHistory = (id: string) => {
    if (lastNow.current.has(id)) return
    history([id], date).then(({ last: l, best: b }) => {
      setLast((m) => new Map(m).set(id, l.get(id) ?? null))
      setBest((m) => new Map(m).set(id, b.get(id) ?? null))
      const t = targetNow.current
      const item = cur.current.items.find((i) => i.exerciseId === id)
      if (t.ex === id && t.set < 0 && !typed.current && item && !item.sets.length) setAimState(nextSet([], l.get(id) ?? null, id))
    }, () => {})
  }

  const log = () => {
    const ex = target.ex
    if (!ex) return
    const now = Date.now()
    if (target.set >= 0) {
      const next = editSet(cur.current, ex, target.set, aim, now)
      commit(next, [ex])
      choose(ex, next)
      return
    }
    const id = newSetId()
    const plusOf = () => list.current?.querySelector<HTMLElement>(`[data-plus="${CSS.escape(ex)}"]`) ?? null
    const plus = plusOf()
    const before = plus?.getBoundingClientRect()
    const next = logSet(cur.current, ex, aim, id, now)
    flushSync(() => {
      commit(next, [ex])
      // On to the next grey plate (PRD-next Part 3), or the same numbers again past the last.
      setAimState(aimFor(ex, next))
      typed.current = false
    })
    // The new plate spins in where its grey plate was. The dashed plus slides along,
    // or grows in once the last grey plate is filled.
    const disc = list.current?.querySelector<HTMLElement>(`[data-set="${id}"] .set-disc`)
    if (disc) play(disc, [{ transform: 'rotate(-180deg) scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, easing: EASE })
    const after = plusOf()
    if (after && after === plus && before) {
      const now2 = after.getBoundingClientRect()
      const dx = before.left - now2.left
      const dy = before.top - now2.top
      if (dx || dy) play(after, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 600, easing: EASE })
    } else if (after) {
      play(after, [{ transform: 'scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: EASE })
    }
  }

  const removeSet = () => {
    const { ex, set } = target
    if (!ex || set < 0) return
    const { workout, removed } = deleteSet(cur.current, ex, set, Date.now())
    commit(workout, [ex])
    choose(ex, workout)
    showUndo('Set deleted', () => {
      const back = restoreSet(cur.current, ex, set, removed, Date.now())
      commit(back, [ex])
      setUndo(null)
      const t = targetNow.current
      if (t.ex === ex && t.set < 0 && !typed.current) setAimState(aimFor(ex, back))
    })
  }

  const pickSet = (ex: string, j: number) => {
    const t = targetNow.current
    if (t.ex === ex && t.set === j) return choose(ex)
    const s = cur.current.items.find((i) => i.exerciseId === ex)!.sets[j]
    setTarget({ ex, set: j })
    setAimState({ kg: s.kg, reps: s.reps })
    typed.current = false
  }

  const add = (e: Exercise) => {
    setPicking(false)
    const next = addExercise(cur.current, e.id, Date.now())
    flushSync(() => {
      if (next !== cur.current) commit(next, [])
      choose(e.id, next)
    })
    list.current?.querySelector(`[data-ex="${CSS.escape(e.id)}"]`)?.scrollIntoView({ block: 'nearest' })
    fetchHistory(e.id)
  }

  const removeExerciseNow = (id: string) => {
    setOptions(null)
    const name = store.exercise(id)?.name ?? 'Exercise'
    const { workout, removed, index } = removeExercise(cur.current, id, Date.now())
    commit(workout, [id])
    if (targetNow.current.ex === id) choose(workout.items[Math.min(index, workout.items.length - 1)]?.exerciseId ?? null, workout)
    showUndo(`${name} removed`, () => {
      const back = restoreItem(cur.current, index, removed, Date.now())
      commit(back, [id])
      setUndo(null)
    })
  }

  const move = (from: number, to: number) => commit(moveExercise(cur.current, from, to, Date.now()), [])

  const optionsIndex = options ? w.items.findIndex((i) => i.exerciseId === options) : -1
  const active = target.ex ? w.items.find((i) => i.exerciseId === target.ex) : undefined
  const activeName = target.ex ? (store.exercise(target.ex)?.name ?? '') : ''
  const title = active ? `${activeName}, set ${target.set < 0 ? active.sets.length + 1 : target.set + 1}` : 'Add an exercise first'
  const inWorkout = useMemo(() => new Set(w.items.map((i) => i.exerciseId)), [w])
  const busy = picking || options !== null

  return (
    <div ref={root} tabIndex={-1} className="workout" data-open={open} data-colour={plate?.colour ?? 'grey'} inert={!open} aria-hidden={!open}>
      <div className="workout-main" inert={busy}>
        <header className="workout-header">
          <button type="button" className="press icon-btn" aria-label={backLabel} onClick={onBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h1 className="workout-title font-display">{plate?.name ?? ''}</h1>
          <span className="workout-date">{shortDayName(date)}</span>
        </header>

        <div className="workout-list" ref={list}>
          {w.items.map((item) => {
            const id = item.exerciseId
            const name = store.exercise(id)?.name ?? 'Exercise'
            const note = noteText(item.sets, last.get(id), best.get(id))
            const nextOn = target.ex === id && target.set < 0
            const waiting = last.get(id)?.sets.slice(item.sets.length) ?? []
            return (
              <div key={id} className="workout-row" data-row data-ex={id}>
                <div className="workout-row-head">
                  <button
                    type="button"
                    className="workout-name"
                    aria-haspopup="dialog"
                    onPointerDown={(e) => holdToDrag(e, e.currentTarget.closest<HTMLElement>('[data-row]')!, list.current!, (a, b) => flushSync(() => move(a, b)))}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() => setOptions(id)}
                  >
                    {name}
                  </button>
                  {note && <span className={note === 'First time' ? 'workout-note' : 'workout-note workout-best'}>{note}</span>}
                </div>
                <div className="workout-sets">
                  {item.sets.map((s, j) => (
                    <button
                      key={s.id}
                      type="button"
                      className="press set"
                      data-set={s.id}
                      aria-label={setLabel(name, j, s)}
                      aria-pressed={target.ex === id && target.set === j}
                      onClick={() => pickSet(id, j)}
                    >
                      <span className="set-disc">
                        <span className="set-hub" />
                        <span className="set-reps font-head">{s.reps}</span>
                      </span>
                      <span className="set-kg">{kgText(s.kg)}</span>
                    </button>
                  ))}
                  {waiting.map((s, k) => {
                    const j = item.sets.length + k
                    return (
                      <button
                        key={`ghost ${j}`}
                        type="button"
                        className="press set-ghost"
                        aria-label={ghostLabel(name, j, s)}
                        aria-pressed={nextOn && k === 0}
                        onClick={() => (nextOn ? undefined : choose(id))}
                      >
                        <span className="set-disc">
                          <span className="set-hub" />
                          <span className="set-reps font-head">{s.reps}</span>
                        </span>
                        <span className="set-kg">{kgText(s.kg)}</span>
                      </button>
                    )
                  })}
                  {waiting.length === 0 && (
                    <button
                      key="plus"
                      type="button"
                      className="press set-next"
                      data-plus={id}
                      aria-label={`Next set of ${name}`}
                      aria-pressed={nextOn}
                      onClick={() => (nextOn ? undefined : choose(id))}
                    >
                      <Plus />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          <button type="button" className="press workout-add" onClick={() => setPicking(true)}>
            <Plus />
            Add exercise
          </button>
        </div>

        <SetDock
          title={title}
          aim={aim}
          step={target.ex ? (store.exercise(target.ex)?.step ?? 2.5) : 2.5}
          editing={target.set >= 0}
          disabled={!active}
          onAim={(a) => {
            typed.current = true
            setAimState(a)
          }}
          onLog={log}
          onDelete={removeSet}
          undo={undo && { text: undo.text, onUndo: undo.run }}
        />
      </div>

      <ExerciseSheet
        open={open && picking}
        exercises={store.exercises()}
        plate={plateId ? { id: plateId, areas: type?.areas ?? [] } : null}
        inWorkout={inWorkout}
        tops={data.tops}
        onPick={add}
        onCreate={(name) => {
          const e = store.createExercise(name, Date.now())
          bump()
          add(e)
        }}
        onClose={() => setPicking(false)}
      />
      <ExerciseOptions
        open={open && options !== null}
        name={options ? (store.exercise(options)?.name ?? '') : ''}
        canUp={optionsIndex > 0}
        canDown={optionsIndex >= 0 && optionsIndex < w.items.length - 1}
        onRename={(text) => {
          if (options) store.renameExercise(options, text)
          bump()
        }}
        onMove={(d) => {
          if (optionsIndex >= 0) move(optionsIndex, optionsIndex + d)
        }}
        onRemove={() => options && removeExerciseNow(options)}
        onClose={() => setOptions(null)}
      />
    </div>
  )
}
