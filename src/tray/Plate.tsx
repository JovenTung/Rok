import type { GymType } from '../storage/types'

export const GYM_TYPES: GymType[] = ['gym', 'upper', 'lower']
export const TYPE_NAME: Record<GymType, string> = { gym: 'Gym', upper: 'Upper', lower: 'Lower' }

const rim = (t: GymType) => ({ backgroundColor: `var(--${t})` })
const centre = (t: GymType) => ({ backgroundColor: `var(--${t}-c)` })

/** 64 px tray plate: rim, centre, hole and two white tabs. Fills its positioned parent. */
export function TrayPlate({ type }: { type: GymType }) {
  return (
    <span className="absolute inset-0 rounded-full shadow-[0_3px_0_rgba(12,20,36,.18)]" style={rim(type)}>
      <span className="absolute inset-[9px] rounded-full" style={centre(type)} />
      <span className="absolute inset-[25px] rounded-full bg-tray" />
      <span className="absolute top-[2px] left-[29px] h-[5px] w-[6px] rounded-[2px] bg-white/85" />
      <span className="absolute bottom-[2px] left-[29px] h-[5px] w-[6px] rounded-[2px] bg-white/85" />
    </span>
  )
}

/** 42 px calendar plate: rim and centre. Fills its positioned parent. */
export function DayPlate({ type }: { type: GymType }) {
  return (
    <span className="absolute inset-0 rounded-full shadow-[0_3px_0_rgba(12,20,36,.2)]" style={rim(type)}>
      <span className="absolute inset-[7px] rounded-full" style={centre(type)} />
    </span>
  )
}
