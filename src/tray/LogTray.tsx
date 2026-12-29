import type { CSSProperties, Ref } from 'react'
import { longDayName } from '../calendar/monthMath'
import type { Plate } from '../storage/plates'
import type { DateKey, DayLog, SessionType } from '../storage/types'
import { ctaText } from '../workout/counts'
import type { Rect } from './flight'
import { JugLarge, JugSmall } from './Jug'
import { TrayPlate } from './Plate'

interface Props {
  heading: string
  log: DayLog | undefined
  /** The active plates, in tray order. */
  plates: SessionType[]
  /** Called with where the tapped plate sits, so it can fly to the day from there. */
  onTapGym: (id: string, from: Rect) => void
  onToggleBoulder: (from: Rect) => void
  onEditPlates: () => void
  /** Exercises and sets logged on this day, if any. */
  sets: readonly [number, number] | undefined
  onOpenWorkout: () => void
  pencilRef?: Ref<HTMLButtonElement>
}

function Tick() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

/**
 * "Today, Tuesday 29 December", or the day's name; the year is added outside this year.
 * A day logged under a removed (archived) plate starts with that plate's name instead,
 * since the tray no longer shows it: "Upper, Tue 8 December".
 */
export function trayHeading(key: DateKey, today: DateKey, plate: Plate | null = null): string {
  const name = longDayName(key)
  const year = key.slice(0, 4) === today.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`
  if (plate?.archived) {
    const [weekday, ...rest] = name.split(' ')
    return `${plate.name}, ${weekday.slice(0, 3)} ${rest.join(' ')}${year}`
  }
  if (key === today) return `Today, ${name}`
  return name + year
}

/** The still box of the plate or jug inside a tray button (the drawing itself may be mid-transition). */
const flyFrom = (button: HTMLElement): Rect => button.querySelector('[data-fly]')!.getBoundingClientRect()

export function LogTray({ heading, log, plates, onTapGym, onToggleBoulder, onEditPlates, sets, onOpenWorkout, pencilRef }: Props) {
  const gym = log?.gym ?? null
  const boulder = log?.boulder ?? false
  const snug = plates.length > 3
  const Jug = snug ? JugSmall : JugLarge

  return (
    <section className="tray" aria-label="Log a day" data-count={plates.length}>
      <div className="tray-head">
        <h2 className="font-head text-[20px] leading-[1.3] font-bold tracking-[-0.01em]">{heading}</h2>
        <button ref={pencilRef} type="button" className="press icon-btn" aria-label="Edit plates" onClick={onEditPlates}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4.5 19.5l1-4.2L16.4 4.4a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5zM14.4 6.4l3.2 3.2" />
          </svg>
        </button>
      </div>
      <div className="tray-picks" style={{ '--cols': plates.length + 1 } as CSSProperties}>
        {plates.map((t) => (
          <button
            key={t.id}
            type="button"
            className="press tray-pick"
            aria-pressed={gym === t.id}
            data-pick={t.id}
            onClick={(e) => onTapGym(t.id, flyFrom(e.currentTarget))}
          >
            <span className="tray-spot">
              <span className="tray-disc" data-fly>
                <span className="tray-slot" data-on={gym === t.id}>
                  <Tick />
                </span>
                <span className="tray-plate" data-on={gym === t.id}>
                  <TrayPlate colour={t.colour} />
                </span>
              </span>
            </span>
            <span className="tray-name">{t.name}</span>
          </button>
        ))}
        <button type="button" className="press tray-pick" aria-pressed={boulder} data-pick="jug" onClick={(e) => onToggleBoulder(flyFrom(e.currentTarget))}>
          <span className="tray-jug-box">
            <span className="tray-slot tray-slot-jug" data-on={boulder}>
              <Tick />
            </span>
            <span className="tray-jug" data-on={boulder}>
              <span className="block" data-fly>
                <Jug />
              </span>
            </span>
          </span>
          <span className="tray-name">Boulder</span>
        </button>
      </div>
      {gym && sets ? (
        <button type="button" className="press tray-cta bg-field font-semibold text-ink" onClick={onOpenWorkout}>
          {ctaText(sets)}
        </button>
      ) : gym ? (
        <button type="button" className="press tray-cta bg-ink font-semibold text-tray" onClick={onOpenWorkout}>
          Add sets and reps
        </button>
      ) : (
        <p className="tray-cta grid place-items-center text-mut">{boulder ? 'Bouldering logged' : 'Tap a plate or the jug to log it'}</p>
      )}
    </section>
  )
}
