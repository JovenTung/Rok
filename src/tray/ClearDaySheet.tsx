import { useEffect, useRef } from 'react'
import { shortDayName } from '../calendar/monthMath'
import type { DateKey } from '../storage/types'
import { plural } from '../workout/counts'

export interface ClearAsk {
  date: DateKey
  plateId: string
  plateName: string
  sets: readonly [number, number]
}

interface Props {
  ask: ClearAsk | null
  onClear: () => void
  onKeep: () => void
}

/** Asked before a plate is taken off a day that has sets, since clearing deletes them. */
export function ClearDaySheet({ ask, onClear, onKeep }: Props) {
  const open = ask !== null
  const sheet = useRef<HTMLDivElement>(null)
  // Keeps its words while it slides away.
  const shown = useRef<ClearAsk | null>(null)
  if (ask) shown.current = ask
  const a = shown.current

  useEffect(() => {
    if (open) sheet.current?.focus({ preventScroll: true })
  }, [open])

  return (
    <>
      <div className="veil" data-open={open} aria-hidden="true" onClick={onKeep} />
      <div
        ref={sheet}
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-title"
        aria-describedby="clear-text"
        tabIndex={-1}
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onKeep()
        }}
      >
        <h2 id="clear-title" className="font-head text-[24px] leading-[1.3] font-bold tracking-[-0.01em]">
          {a ? `Clear ${a.plateName} from ${shortDayName(a.date)}?` : ''}
        </h2>
        <p id="clear-text" className="mt-2 text-[17px] text-mut">
          {a ? `Its ${plural(a.sets[0], 'exercise')} and ${plural(a.sets[1], 'set')} will be deleted.` : ''}
        </p>
        <button type="button" className="press clear-go" onClick={onClear}>
          Clear day
        </button>
        <button type="button" className="press clear-keep" onClick={onKeep}>
          Keep
        </button>
      </div>
    </>
  )
}
