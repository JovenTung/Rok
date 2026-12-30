import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { EASE, play } from '../app/animate'
import { Barbell } from '../barbell/Barbell'
import type { DateKey, DayStore } from '../storage/types'
import { DaysChart } from './DaysChart'
import type { ProgressData } from './load'
import { changeShort, latestLift, liftColour, liftsInRange, RANGE_NAME, RANGES, SPAN, type Lift, type Range } from './series'
import { StrengthChart } from './StrengthChart'

export { prepare, preparedNow } from './load'
export type { ProgressData } from './load'

// Progress (PRD F8, F9): Strength and Days tabs sharing one range control, starting on 6M
// and on the lift trained most recently. With too little to chart, an empty bar says so,
// and Days still opens. Slides in from the right like the workout; Back closes it.

type Tab = 'strength' | 'days'

interface Props {
  data: ProgressData
  open: boolean
  store: DayStore
  onBack: () => void
  /** The lift to open on, from an exercise's Chart button. */
  initial?: string
  backLabel?: string
}

/** The app's column is at most 480 px wide (PRD-next Part 1). */
function useColumnWidth(): number {
  const measure = () => document.getElementById('root')?.clientWidth || Math.min(innerWidth, 480)
  const [w, setW] = useState(measure)
  useEffect(() => {
    const on = () => setW(measure())
    addEventListener('resize', on)
    return () => removeEventListener('resize', on)
  }, [])
  return w
}

const even = (x: number) => Math.round(x / 2) * 2

function Spark({ lift }: { lift: Lift }) {
  const kgs = lift.points.map((p) => p.kg)
  const lo = Math.min(...kgs)
  const hi = Math.max(...kgs)
  const n = kgs.length - 1
  const d = kgs.map((v, i) => `${i ? 'L' : 'M'}${even(2 + (60 * i) / Math.max(1, n))} ${even(20 - (16 * (v - lo)) / Math.max(1, hi - lo))}`).join('')
  return (
    <svg width="64" height="24" viewBox="0 0 64 24" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--c)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function ProgressScreen({ data, open, store, onBack, initial, backLabel = 'Back to calendar' }: Props) {
  const [tab, setTab] = useState<Tab>('strength')
  const [range, setRange] = useState<Range>(() =>
    initial && !liftsInRange(data.tops, data.today, 6).some((l) => l.id === initial) ? 12 : 6,
  )
  const lifts = useMemo(() => liftsInRange(data.tops, data.today, range), [data, range])
  const [chosen, setChosen] = useState<string | null>(initial ?? null)
  const lift = lifts.find((l) => l.id === chosen) ?? latestLift(lifts)
  const width = useColumnWidth() - 40
  const root = useRef<HTMLElement>(null)

  // Which days each lift was logged on, for its colour when no plate's areas cover it.
  const datesOf = useMemo(() => {
    const out = new Map<string, DateKey[]>()
    for (const t of data.tops) {
      const list = out.get(t.exerciseId)
      if (list) list.push(t.date)
      else out.set(t.exerciseId, [t.date])
    }
    return out
  }, [data])
  const ex = (id: string) => data.store.exercise(id)
  const colourOf = (l: Lift) => liftColour(ex(l.id)?.area ?? null, store, datesOf.get(l.id) ?? [])

  // Slides in from the right as it appears; leaving is a CSS transition (progress.css).
  useLayoutEffect(() => {
    const el = root.current!
    el.focus({ preventScroll: true })
    play(el, [{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 500, easing: EASE })
  }, [])

  return (
    <section ref={root} tabIndex={-1} className="progress" data-open={open} inert={!open} aria-hidden={!open} aria-label="Progress">
      <header className="screen-header">
        <button type="button" className="press icon-btn" aria-label={backLabel} onClick={onBack}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className="screen-title font-display">Progress</h1>
      </header>
      <div className="progress-controls">
        <div className="tabs">
          {(['strength', 'days'] as const).map((t) => (
            <button key={t} type="button" className="tab" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === 'strength' ? 'Strength' : 'Days'}
            </button>
          ))}
        </div>
        <div className="ranges">
          {RANGES.map((r) => (
            <button key={r} type="button" className="range" aria-pressed={range === r} aria-label={`Show ${SPAN[r]}`} onClick={() => setRange(r)}>
              <span>{RANGE_NAME[r]}</span>
            </button>
          ))}
        </div>
      </div>

      {tab === 'days' ? (
        <DaysChart key={range} store={store} today={data.today} range={range} width={width} />
      ) : lift ? (
        <>
          <StrengthChart key={`${lift.id} ${range}`} lift={lift} name={ex(lift.id)?.name ?? ''} colour={colourOf(lift)} range={range} width={width} />
          <section className="progress-sheet" aria-labelledby="lifts-title">
            <h2 id="lifts-title" className="progress-sheet-title">
              Your lifts, most improved first
            </h2>
            <ul className="lifts">
              {lifts.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    className="lift-row"
                    aria-pressed={l.id === lift.id}
                    style={{ '--c': `var(--${colourOf(l)}-line)` } as CSSProperties}
                    onClick={() => setChosen(l.id)}
                  >
                    <span className="lift-row-name">{ex(l.id)?.name ?? ''}</span>
                    <Spark lift={l} />
                    <span className="lift-row-change">{changeShort(l.change)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <div className="progress-empty">
          <div className="progress-empty-bar" aria-hidden="true">
            <Barbell plates={[]} month="empty" />
          </div>
          <div className="progress-empty-text">
            <h2>Nothing on the bar yet</h2>
            <p>Log the same lift on two days and its chart starts here.</p>
            <button type="button" className="press progress-go" onClick={onBack}>
              Log a session
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
