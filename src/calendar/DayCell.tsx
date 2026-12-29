import { memo, useLayoutEffect, useRef } from 'react'
import { EASE, POP, cancel, isPlaying, play } from '../app/animate'
import type { Plate } from '../storage/plates'
import type { DateKey, DayLog } from '../storage/types'
import { JUG, PLATE, flightFrames, land, pose, type Kind, type Pose } from '../tray/flight'
import { JugSmall } from '../tray/Jug'
import { DayPlate } from '../tray/Plate'
import { longDayName } from './monthMath'

interface Props {
  dayKey: DateKey
  day: number
  col?: number
  log: DayLog | undefined
  /** The day's plate looked up from the user's plates; the same object while it is unchanged. */
  plate: Plate | null
  selected: boolean
  isToday: boolean
  disabled: boolean
  onSelect: (key: DateKey) => void
}

type JugState = keyof typeof JUG

/**
 * Plays a plate or jug from its old pose to its new one. A part sent from the
 * tray flies in from there; anything still moving is replaced from where it is
 * now, so quick taps never wait and never leave a part stuck halfway.
 */
function move(el: HTMLElement, key: DateKey, kind: Kind, from: Pose, to: Pose, via?: Pose) {
  const moving = isPlaying(el)
  const now = moving ? getComputedStyle(el).transform : pose(from)
  cancel(el)
  if (to.s === 0) {
    if (moving) play(el, [{ transform: now, opacity: 1 }, { transform: now, opacity: 0 }], { duration: 200, easing: 'ease-out' })
    else play(el, [{ transform: now }, { transform: pose(to) }], { duration: 400, easing: EASE })
    return
  }
  const tray = land(key, kind)
  if (tray) {
    const { frames, duration } = flightFrames(tray, el.getBoundingClientRect(), to, via)
    play(el, frames, { duration }, true)
  } else if (moving || from !== to) {
    play(el, [{ transform: now }, { transform: pose(to) }], { duration: 500, easing: POP })
  }
}

export const DayCell = memo(function DayCell({ dayKey, day, col, log, plate, selected, isToday, disabled, onSelect }: Props) {
  const gym = log?.gym ?? null
  const boulder = log?.boulder ?? false
  const jugState: JugState = boulder ? (gym ? 'both' : 'on') : 'off'
  const plateRef = useRef<HTMLSpanElement>(null)
  const jugRef = useRef<HTMLSpanElement>(null)

  // Keep the last plate and jug mounted after they are cleared so they can shrink away.
  const lastPlate = useRef<Plate | null>(plate)
  if (plate) lastPlate.current = plate
  const hadJug = useRef(boulder)
  if (boulder) hadJug.current = true
  const shownPlate = plate ?? lastPlate.current

  const shown = useRef({ gym, jugState })
  useLayoutEffect(() => {
    const before = shown.current
    shown.current = { gym, jugState }
    if (before.gym !== gym && plateRef.current) {
      move(plateRef.current, dayKey, 'plate', before.gym ? PLATE.on : PLATE.off, gym ? PLATE.on : PLATE.off)
    }
    if (before.jugState !== jugState && jugRef.current) {
      // Landing on a gym day, the jug arrives in the centre and then shrinks to the plate's edge.
      move(jugRef.current, dayKey, 'jug', JUG[before.jugState], JUG[jugState], jugState === 'both' ? JUG.on : undefined)
    }
  }, [dayKey, gym, jugState])

  const fg = plate ? `var(--${plate.colour}-fg)` : boulder ? '#ffffff' : isToday ? 'var(--ink)' : 'var(--mut)'
  const label = `${longDayName(dayKey)}, ${plate ? plate.name : 'no gym'}${boulder ? ', bouldering' : ''}`

  return (
    <button
      type="button"
      className="press day"
      style={col ? { gridColumnStart: col } : undefined}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={label}
      data-day={dayKey}
      onClick={() => onSelect(dayKey)}
    >
      <span className="day-ring" data-on={selected} />
      {shownPlate && (
        <span ref={plateRef} className="day-plate" style={{ transform: pose(gym ? PLATE.on : PLATE.off) }}>
          <DayPlate colour={shownPlate.colour} />
        </span>
      )}
      {hadJug.current && (
        <span ref={jugRef} className="day-jug" style={{ transform: pose(JUG[jugState]) }}>
          <JugSmall />
        </span>
      )}
      <span className="day-num" data-jug={jugState === 'on'} style={{ color: fg }}>
        {day}
      </span>
    </button>
  )
})
