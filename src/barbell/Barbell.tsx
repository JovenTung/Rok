import type { CSSProperties } from 'react'
import type { BarbellPlate } from '../calendar/counts'
import type { GymType } from '../storage/types'

// Plate heights out of the barbell's full 84 px (prototype line 200).
const HEIGHT: Record<GymType, number> = { gym: 54, upper: 66, lower: 80 }

export function Barbell({ plates }: { plates: BarbellPlate[] }) {
  return (
    <div className="barbell" aria-hidden="true">
      <div className="barbell-bar" />
      <div className="barbell-stop" />
      <div className="barbell-plates">
        {plates.map((p) => (
          <div
            key={p.key}
            className="barbell-plate"
            style={{ '--h': HEIGHT[p.type], backgroundColor: `var(--${p.type})` } as CSSProperties}
          />
        ))}
        <div className="barbell-collar" />
      </div>
    </div>
  )
}
