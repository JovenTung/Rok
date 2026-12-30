import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { EASE, play } from '../app/animate'
import type { Plate } from '../storage/plates'
import type { DateKey, DayLog } from '../storage/types'
import { DayCell } from './DayCell'
import { dayKey, isFuture, monthLayout, type YearMonth } from './monthMath'
import { swipeStep } from './swipe'

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface Props {
  view: YearMonth
  days: Record<DateKey, DayLog>
  lookup: (id: string | null | undefined) => Plate | null
  selected: DateKey
  today: DateKey
  onSelect: (key: DateKey) => void
  onSwipe: (delta: 1 | -1) => void
}

export function MonthGrid({ view, days, lookup, selected, today, onSelect, onSwipe }: Props) {
  const grid = useRef<HTMLDivElement>(null)

  // A new month slides in 60 px from the side you're heading to, and fades in.
  const shown = useRef(view)
  useLayoutEffect(() => {
    const dir = Math.sign((view.y - shown.current.y) * 12 + view.m - shown.current.m)
    shown.current = view
    if (dir && grid.current) {
      play(grid.current, [{ transform: `translateX(${dir * 60}px)`, opacity: 0 }, { transform: 'translateX(0px)', opacity: 1 }], {
        duration: 500,
        easing: EASE,
      })
    }
  }, [view])

  // Swipe: a sideways drag changes month. The click that may follow it is swallowed,
  // so a swipe that starts and ends on one day doesn't also select that day.
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const swiped = useRef(false)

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
        plate={lookup(days[k]?.gym)}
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
      <div
        ref={grid}
        className="days"
        style={style}
        onPointerDown={(e) => {
          swiped.current = false
          drag.current = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
        }}
        onPointerUp={(e) => {
          const start = drag.current
          drag.current = null
          if (!start || start.id !== e.pointerId) return
          const step = swipeStep(e.clientX - start.x, e.clientY - start.y)
          if (step) {
            swiped.current = true
            onSwipe(step)
          }
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onClickCapture={(e) => {
          if (!swiped.current) return
          swiped.current = false
          e.stopPropagation()
          e.preventDefault()
        }}
      >
        {cells}
      </div>
    </>
  )
}
