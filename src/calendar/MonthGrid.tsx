import type { CSSProperties } from 'react'
import type { DateKey, DayLog } from '../storage/types'
import { DayCell } from './DayCell'
import { dayKey, isFuture, monthLayout, type YearMonth } from './monthMath'

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface Props {
  view: YearMonth
  days: Record<DateKey, DayLog>
  selected: DateKey
  today: DateKey
  onSelect: (key: DateKey) => void
}

export function MonthGrid({ view, days, selected, today, onSelect }: Props) {
  const { lead, length, rows } = monthLayout(view)
  const cells = []
  for (let n = 1; n <= length; n++) {
    const k = dayKey(view, n)
    cells.push(
      <DayCell
        key={k}
        dayKey={k}
        day={n}
        col={n === 1 ? lead + 1 : undefined}
        log={days[k]}
        selected={k === selected}
        isToday={k === today}
        disabled={isFuture(k, today)}
        onSelect={onSelect}
      />,
    )
  }
  const style = { '--rows': rows, '--row-h': rows > 5 ? '56px' : '64px' } as CSSProperties
  return (
    <>
      <div className="weekdays" aria-hidden="true">
        {WEEKDAY_SHORT.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="days" style={style}>
        {cells}
      </div>
    </>
  )
}
