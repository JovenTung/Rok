import { useMemo, useState } from 'react'
import { MONTHS } from '../calendar/monthMath'
import { JugSmall } from '../tray/Jug'
import type { DateKey, DayStore } from '../storage/types'
import { barUnit, daysTitle, kindsInOrder, monthTotals, type MonthTotal, type Range } from './series'

// Gym days per month, stacked by plate in tray order with removed plates at the bottom in
// grey, and bouldering hanging below as its own green bar (PRD F9). Tapping a month shows
// that month in the headline and the list. Sizes from design/prototype-source.html 177–196.

const GYM_ROOM = 132 // above the line, under the headline
const BOULDER_ROOM = 68 // below the line, above the month names
const even = (x: number) => Math.round(x / 2) * 2
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

interface Props {
  store: DayStore
  today: DateKey
  range: Range
  width: number
}

export function DaysChart({ store, today, range, width }: Props) {
  const [hot, setHot] = useState<number | null>(null)
  const totals = useMemo(() => monthTotals(store.days, today, range), [store.days, today, range])
  const kinds = useMemo(() => kindsInOrder(store.types, totals), [store.types, totals])
  const year = Number(today.slice(0, 4))
  const scope: MonthTotal[] = hot === null ? totals : [totals[hot]]
  const sum = (f: (t: MonthTotal) => number) => scope.reduce((a, t) => a + f(t), 0)
  const listed = kindsInOrder(store.types, scope)

  const unit = barUnit(totals, GYM_ROOM, BOULDER_ROOM)
  const slot = width / totals.length
  const bw = Math.min(28, even(slot - 11))
  const x = Math.floor((slot - bw) / 2)
  const name = (t: MonthTotal) => (t.y === year ? MONTHS[t.m] : `${MONTHS[t.m]} ${t.y}`)

  return (
    <>
      <div className="tally">
        <h2 className="chart-name">{daysTitle(range, hot === null ? null : totals[hot], year)}</h2>
        <p className="chart-head">
          <span className="chart-big">{sum((t) => t.gym)}</span>
          <span className="chart-note">gym days, {sum((t) => t.boulder)} bouldering</span>
        </p>
        <div className="days-chart">
          {totals.map((t, i) => {
            const h = t.gym * unit
            const on = hot === i
            return (
              <button
                key={`${t.y}-${t.m}`}
                type="button"
                className="days-col"
                data-on={on}
                aria-pressed={on}
                aria-label={`${name(t)}, ${plural(t.gym, 'gym day', 'gym days')}, ${t.boulder} bouldering`}
                onClick={() => setHot(on ? null : i)}
              >
                <span className="days-total" style={{ bottom: 103 + h }} aria-hidden="true">
                  {t.gym}
                </span>
                <span className="days-bar" style={{ left: x, width: bw, height: h, animationDelay: `${i * 30}ms` }} aria-hidden="true">
                  {kinds.map((k) =>
                    t.byPlate[k.id] ? <span key={k.id} data-colour={k.colour} style={{ height: t.byPlate[k.id] * unit - 2 }} /> : null,
                  )}
                </span>
                {t.boulder > 0 && (
                  <span className="days-climb" style={{ left: x, width: bw, height: t.boulder * unit, animationDelay: `${i * 30}ms` }} aria-hidden="true" />
                )}
                <span className="days-month" aria-hidden="true">
                  {MONTHS[t.m].slice(0, 3)}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <section className="progress-sheet" aria-labelledby="days-by-type">
        <h2 id="days-by-type" className="progress-sheet-title">
          Days by type
        </h2>
        <ul className="kinds">
          {listed.map((k) => (
            <li key={k.id}>
              <span className="kind-icon" aria-hidden="true">
                <span className="kind-plate" data-colour={k.colour} />
              </span>
              <span className="kind-name">{k.name}</span>
              <span className="kind-count">{sum((t) => t.byPlate[k.id] ?? 0)}</span>
            </li>
          ))}
          <li>
            <span className="kind-icon" aria-hidden="true">
              <JugSmall style={{ width: 23, height: 18 }} />
            </span>
            <span className="kind-name">Boulder</span>
            <span className="kind-count">{sum((t) => t.boulder)}</span>
          </li>
        </ul>
      </section>
    </>
  )
}
