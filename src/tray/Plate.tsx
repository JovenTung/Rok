import type { PlateTint } from '../storage/plates'

// Plate drawings. Each sets data-colour, and CSS (tokens.css) turns that into the rim,
// centre and dark-mode edge colours, so no component spells out a colour.

/** 64 px tray plate: rim, centre, hole and two white tabs. Fills its positioned parent. */
export function TrayPlate({ colour }: { colour: PlateTint }) {
  return (
    <span className="disc disc-tray" data-colour={colour}>
      <span className="disc-hub inset-[9px]" />
      <span className="disc-hole inset-[25px]" />
      <span className="absolute top-[2px] left-[29px] h-[5px] w-[6px] rounded-[2px] bg-white/85" />
      <span className="absolute bottom-[2px] left-[29px] h-[5px] w-[6px] rounded-[2px] bg-white/85" />
    </span>
  )
}

/** 42 px calendar plate: rim and centre. Fills its positioned parent. */
export function DayPlate({ colour }: { colour: PlateTint }) {
  return (
    <span className="disc disc-day" data-colour={colour}>
      <span className="disc-hub inset-[7px]" />
    </span>
  )
}

/** Flat plate with a hole, as in the plates sheet (46 px) and the split chooser (38 px). */
export function FlatPlate({ colour, size }: { colour: PlateTint; size: 38 | 46 }) {
  const big = size === 46
  return (
    <span className="disc" data-colour={colour}>
      <span className={`disc-hub ${big ? 'inset-[7px]' : 'inset-[6px]'}`} />
      <span className={`disc-hole ${big ? 'inset-[18px]' : 'inset-[15px]'}`} />
    </span>
  )
}
