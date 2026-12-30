import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { Frame, ScreenHeader } from '../app/Screen'
import { Sheet } from '../app/Sheet'
import type { ScreenProps } from '../app/useScreens'
import { longDayName, todayKey } from '../calendar/monthMath'
import { AREAS, plateLookup } from '../storage/plates'
import { repository } from '../storage/repository'
import type { Area, Exercise, TopSet } from '../storage/types'
import type { WorkoutStore } from '../storage/workouts'
import { kgText } from '../workout/prefill'
import { forget } from '../workout/session'
import { MAX_EXERCISE_NAME, cleanName } from '../workout/suggest'
import { bestNote, canChart, sessionDay, type Session } from './list'
import { offerUndo } from './undo'
import '../styles/exercises.css'

// One exercise (PRD-next Part 4; design/screens/exercise.png and exercise-edit.png): its
// heaviest set, a Chart button that opens Progress on it, and every session with its sets
// as plates in the colour of the day's plate, 20 at a time. Tapping a session opens it.

const PAGE = 20
const STEPS = [1, 2.5, 5]
const AREA_NAME: Record<Area, string> = { push: 'Push', pull: 'Pull', legs: 'Legs', core: 'Core' }

interface Data {
  store: WorkoutStore
  id: string
  best: TopSet | null
  sessions: Session[]
}

async function read(store: WorkoutStore, id: string, count = PAGE): Promise<Data> {
  const [best, sessions] = await Promise.all([store.bestOf(id), store.sessionsOf(id, null, count)])
  return { store, id, best, sessions }
}

export async function prepare(id?: string): Promise<Data> {
  return read(await repository().workouts(), id!)
}

const Pencil = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 19.5l1-4.2L16.4 4.4a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5zM14.4 6.4l3.2 3.2" />
  </svg>
)

export function Screen({ open, covered, blocked, data: first, nav }: ScreenProps<Data>) {
  const repo = repository()
  const days = useSyncExternalStore(repo.subscribe, repo.getDays)
  const lookup = useMemo(() => plateLookup(days.types), [days.types])
  const [data, setData] = useState(first)
  const { store, id } = data
  const ex = store.exercise(id)!
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const [editing, setEditing] = useState(false)
  const today = todayKey()

  // More sessions as the list nears its end.
  const end = useRef<HTMLDivElement>(null)
  const more = useRef(data.sessions.length === PAGE)
  const loading = useRef(false)
  useEffect(() => {
    const el = end.current
    if (!el) return
    const watch = new IntersectionObserver((seen) => {
      if (!seen[0].isIntersecting || !more.current || loading.current) return
      loading.current = true
      const last = data.sessions[data.sessions.length - 1]?.date ?? null
      store.sessionsOf(id, last, PAGE).then(
        (next) => {
          loading.current = false
          more.current = next.length === PAGE
          if (next.length) setData((d) => (d.id === id ? { ...d, sessions: [...d.sessions, ...next] } : d))
        },
        () => (loading.current = false),
      )
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [data, id, store])

  // Back from one of its workouts, or from Progress: its sets may have changed.
  const shown = useRef(true)
  useEffect(() => {
    if (covered || blocked) return
    if (shown.current) {
      shown.current = false
      return
    }
    read(store, id, Math.max(PAGE, data.sessions.length)).then((d) => setData(d), () => {})
  }, [covered]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Combined into another exercise: this page becomes that one. */
  const becomes = (into: string) => read(store, into).then((d) => setData(d))

  return (
    <>
      <Frame open={open} covered={covered} blocked={blocked || editing} label={ex.name} className="exercise">
        <ScreenHeader title={ex.name} backLabel="Back to exercises" onBack={nav.back} plain>
          <button type="button" className="press icon-btn" aria-label="Edit exercise" onClick={() => setEditing(true)}>
            <Pencil />
          </button>
        </ScreenHeader>
        <div className="ex-head">
          <div>
            <p className="ex-label">Heaviest set</p>
            {data.best ? (
              <>
                <p className="ex-best">{kgText(data.best.kg)}</p>
                <p className="ex-label">{bestNote(data.best, today)}</p>
              </>
            ) : (
              <p className="ex-best ex-best-none">No sets yet</p>
            )}
          </div>
          {canChart(data.sessions, today) && (
            <button type="button" className="press ex-chart" onClick={() => nav.openChart(id)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 19v-5M12 19V9M19 19V5" />
              </svg>
              Chart
            </button>
          )}
        </div>
        <section className="ex-sessions" aria-labelledby="ex-sessions-title">
          <h2 id="ex-sessions-title">Every session</h2>
          {data.sessions.length === 0 && <p className="ex-empty">Sessions you log with it show here.</p>}
          {data.sessions.map((s) => {
            const plate = lookup(days.days[s.date]?.gym) ?? lookup('')
            const label = `${longDayName(s.date)}${s.date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${s.date.slice(0, 4)}`}: ${s.sets
              .map((x) => `${x.reps} reps at ${x.kg === 0 ? 'body weight' : `${kgText(x.kg).replace('kg', 'kilograms')}`}`)
              .join(', ')}`
            return (
              <button key={s.date} type="button" className="press ex-session" aria-label={label} onClick={() => nav.openWorkout(s.date)}>
                <span className="ex-session-day">{sessionDay(s.date, today)}</span>
                <span className="ex-session-sets" aria-hidden="true">
                  {s.sets.map((x) => (
                    <span key={x.id} className="ex-set">
                      <span className="ex-disc" data-colour={plate!.colour}>
                        <span className="ex-hub" />
                        <span className="ex-reps">{x.reps}</span>
                      </span>
                      <span className="ex-kg">{kgText(x.kg)}</span>
                    </span>
                  ))}
                </span>
              </button>
            )
          })}
          <div ref={end} className="ex-end" />
        </section>
      </Frame>
      <EditSheet
        open={editing}
        exercise={ex}
        store={store}
        onChange={bump}
        onClose={() => setEditing(false)}
        onCombined={(into) => {
          setEditing(false)
          void becomes(into)
        }}
        onDeleted={() => {
          setEditing(false)
          offerUndo(id, ex.name)
          nav.back()
        }}
      />
    </>
  )
}

interface EditProps {
  open: boolean
  exercise: Exercise
  store: WorkoutStore
  onChange: () => void
  onClose: () => void
  onCombined: (into: string) => void
  onDeleted: () => void
}

/**
 * Edit exercise: its name (renaming keeps all history; a name another exercise has asks
 * whether to combine the two), how much the weight steppers move, and what it trains,
 * which decides where it's suggested. Delete hides it; its sets stay.
 */
function EditSheet({ open, exercise, store, onChange, onClose, onCombined, onDeleted }: EditProps) {
  const repo = repository()
  const [name, setName] = useState(exercise.name)
  const [ask, setAsk] = useState<Exercise | null>(null)
  const [busy, setBusy] = useState(false)
  // Tapping Done blurs the name first; if that blur just asked, the tap shouldn't close.
  const justAsked = useRef(0)

  useEffect(() => {
    if (open) setName(exercise.name)
    else setAsk(null)
  }, [open, exercise.name])

  const settle = () => {
    const clean = cleanName(name)
    if (!clean || clean === exercise.name) return setName(exercise.name)
    const other = store.named(clean)
    if (other && other.id !== exercise.id) {
      justAsked.current = performance.now()
      return setAsk(other)
    }
    store.renameExercise(exercise.id, clean)
    setName(clean)
    onChange()
  }

  const combine = async () => {
    if (!ask || busy) return
    setBusy(true)
    try {
      const dates = await store.combineExercises(exercise.id, ask.id)
      // Days with both now have one exercise fewer; prepared workouts hold the old one.
      await Promise.all(dates.map((d) => repo.loadWorkout(d)))
      forget()
      onCombined(ask.id)
    } catch (err) {
      console.warn('Rok: could not combine', err)
      setName(exercise.name)
    } finally {
      setBusy(false)
      setAsk(null)
    }
  }

  // Done with a name another exercise has: stay open and ask first. Done while asking
  // keeps them apart.
  const close = () => {
    if (performance.now() - justAsked.current < 400) return
    if (!ask) {
      const clean = cleanName(name)
      const other = clean && clean !== exercise.name ? store.named(clean) : undefined
      if (other && other.id !== exercise.id) {
        justAsked.current = performance.now()
        return setAsk(other)
      }
      settle()
    }
    onClose()
  }

  return (
    <Sheet open={open} title="Edit exercise" onClose={close}>
      <input
        className="field ex-name"
        value={name}
        maxLength={MAX_EXERCISE_NAME}
        aria-label="Exercise name"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        onChange={(e) => setName(e.target.value)}
        onBlur={settle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {ask ? (
        <div role="group" aria-labelledby="combine-q">
          <p id="combine-q" className="sheet-text sheet-ask">
            {ask.name} already exists. Combine the two? Every session of {exercise.name} moves to {ask.name}.
          </p>
          <div className="chips">
            <button type="button" className="press chip chip-ink" disabled={busy} onClick={combine}>
              Combine
            </button>
            <button
              type="button"
              className="press chip"
              onClick={() => {
                setAsk(null)
                setName(exercise.name)
              }}
            >
              Keep apart
            </button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="sheet-sub ex-sub">Weight goes up by</h3>
          <div className="chips ex-chips">
            {STEPS.map((step) => (
              <button
                key={step}
                type="button"
                className="press chip ex-chip"
                aria-pressed={exercise.step === step}
                onClick={() => {
                  store.updateExercise(exercise.id, { step })
                  onChange()
                }}
              >
                {step} kg
              </button>
            ))}
          </div>
          <h3 className="sheet-sub ex-sub">Trains</h3>
          <div className="chips ex-chips">
            {AREAS.map((area) => (
              <button
                key={area}
                type="button"
                className="press chip ex-chip"
                aria-pressed={exercise.area === area}
                onClick={() => {
                  store.updateExercise(exercise.id, { area: exercise.area === area ? null : area })
                  onChange()
                }}
              >
                {AREA_NAME[area]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="press ex-delete"
            onClick={() => {
              store.deleteExercise(exercise.id)
              onDeleted()
            }}
          >
            Delete exercise
          </button>
          <p className="ex-delete-note">It leaves your lists. Sets you’ve logged stay.</p>
        </>
      )}
    </Sheet>
  )
}
