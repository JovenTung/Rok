import { longDayName } from '../calendar/monthMath'
import type { DateKey, DayLog, GymType } from '../storage/types'
import type { Rect } from './flight'
import { JugLarge } from './Jug'
import { GYM_TYPES, TYPE_NAME, TrayPlate } from './Plate'

interface Props {
  heading: string
  log: DayLog | undefined
  /** Called with where the tapped plate sits, so it can fly to the day from there. */
  onTapGym: (type: GymType, from: Rect) => void
  onToggleBoulder: (from: Rect) => void
}

/** The still box of the plate or jug inside a tray button (the drawing itself may be mid-transition). */
const flyFrom = (button: HTMLElement): Rect => button.querySelector('[data-fly]')!.getBoundingClientRect()

function Tick() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export function trayHeading(key: DateKey, today: DateKey): string {
  const name = longDayName(key)
  if (key === today) return `Today, ${name}`
  return key.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${key.slice(0, 4)}`
}

export function LogTray({ heading, log, onTapGym, onToggleBoulder }: Props) {
  const gym = log?.gym ?? null
  const boulder = log?.boulder ?? false

  return (
    <section className="tray" aria-label="Log a day">
      <h2 className="mx-[5px] font-head text-[20px] leading-[1.3] font-bold tracking-[-0.01em]">{heading}</h2>
      <div className="tray-picks">
        {GYM_TYPES.map((t) => (
          <button key={t} type="button" className="press tray-pick" aria-pressed={gym === t} data-pick={t} onClick={(e) => onTapGym(t, flyFrom(e.currentTarget))}>
            <span className="relative block h-16 w-16" data-fly>
              <span className="tray-slot" data-on={gym === t}>
                <Tick />
              </span>
              <span className="tray-plate" data-on={gym === t}>
                <TrayPlate type={t} />
              </span>
            </span>
            {TYPE_NAME[t]}
          </button>
        ))}
        <button type="button" className="press tray-pick" aria-pressed={boulder} data-pick="jug" onClick={(e) => onToggleBoulder(flyFrom(e.currentTarget))}>
          <span className="relative block h-16 w-[66px]">
            <span className="tray-slot tray-slot-jug" data-on={boulder}>
              <Tick />
            </span>
            <span className="tray-jug" data-on={boulder} data-fly>
              <JugLarge />
            </span>
          </span>
          Boulder
        </button>
      </div>
      {gym ? (
        <button type="button" className="press tray-cta bg-ink font-semibold text-tray">
          Add sets and reps
        </button>
      ) : (
        <p className="tray-cta grid place-items-center text-mut">{boulder ? 'Bouldering logged' : 'Tap a plate or the jug to log it'}</p>
      )}
    </section>
  )
}
