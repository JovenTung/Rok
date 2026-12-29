import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { EASE, play, reducedMotion } from '../app/animate'
import { PLATE_HEIGHT, type PlateTint } from '../storage/plates'
import type { DateKey } from '../storage/types'

export interface LoadedPlate {
  key: DateKey
  colour: PlateTint
}

const SLIDE_IN: Keyframe[] = [
  { transform: 'translateX(230px)', opacity: 0 },
  { transform: 'translateX(0px)', opacity: 1 },
]

interface Spot {
  x: number
  h: number
}

/**
 * Plates and collar move with FLIP: after each change, every part that moved is
 * played from where it was to where it is now, using transform only. A new plate
 * slides in from the right; a type or colour change grows or shrinks the plate with
 * scaleY, because height goes with colour the way real plates go with weight.
 * Changing month loads the new month's plates one after another.
 */
export function Barbell({ plates, month }: { plates: LoadedPlate[]; month: string }) {
  const row = useRef<HTMLDivElement>(null)
  const last = useRef<{ month: string; spots: Map<string, Spot> } | null>(null)

  useLayoutEffect(() => {
    const els = Array.from(row.current!.children) as HTMLElement[]
    const spots = new Map(els.map((el) => [el.dataset.k!, { x: el.offsetLeft, h: el.offsetHeight }]))
    const before = last.current
    last.current = { month, spots }
    if (!before || reducedMotion()) return

    // Read everything first, then start the animations, so layout is read once.
    const moves: [HTMLElement, Keyframe[], KeyframeAnimationOptions][] = []
    els.forEach((el, i) => {
      const k = el.dataset.k!
      const now = spots.get(k)!
      const was = before.spots.get(k)
      if (k !== 'collar' && before.month !== month) {
        moves.push([el, SLIDE_IN, { duration: 600, easing: EASE, delay: i * 24, fill: 'backwards' }])
      } else if (!was) {
        moves.push([el, SLIDE_IN, { duration: 600, easing: EASE }])
      } else {
        // Start from where it is on screen, even if it was still moving.
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        const dx = was.x + m.e - now.x
        const sy = (was.h * m.d) / now.h
        if (Math.abs(dx) < 0.5 && Math.abs(sy - 1) < 0.01) return
        moves.push([
          el,
          [{ transform: `translateX(${dx}px) scaleY(${sy})` }, { transform: 'translateX(0px) scaleY(1)' }],
          { duration: 600, easing: EASE },
        ])
      }
    })
    for (const [el, frames, opts] of moves) play(el, frames, opts)
  }, [plates, month])

  return (
    <div className="barbell" aria-hidden="true">
      <div className="barbell-bar" />
      <div className="barbell-stop" />
      <div ref={row} className="barbell-plates">
        {plates.map((p) => (
          <div
            key={p.key}
            data-k={p.key}
            data-colour={p.colour}
            className="barbell-plate"
            style={{ '--h': PLATE_HEIGHT[p.colour] } as CSSProperties}
          />
        ))}
        <div data-k="collar" className="barbell-collar" />
      </div>
    </div>
  )
}
