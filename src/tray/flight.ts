import { FLY, POP } from '../app/animate'
import type { DateKey } from '../storage/types'

// A plate or jug "flies" from the tray to a day. The tray can't reach into the
// calendar, so it leaves its position here on tap and the day cell picks it up
// once, right after React has drawn the new state.

export type Kind = 'plate' | 'jug'
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
/** Where a day's plate or jug sits: offset in px and scale, around its centre. */
export interface Pose {
  x: number
  y: number
  s: number
}

export const PLATE = {
  off: { x: 0, y: 0, s: 0 },
  on: { x: 0, y: 0, s: 1 },
} satisfies Record<string, Pose>

/** The jug's 46×46 box: centred alone, or at half size on the plate's lower right (whole pixels). */
export const JUG = {
  off: { x: 0, y: 0, s: 0 },
  on: { x: 0, y: 0, s: 1 },
  both: { x: 13.5, y: 14, s: 0.5 },
} satisfies Record<string, Pose>

const n = (v: number) => +v.toFixed(4)

/** Always translate, rotate, scale, so keyframes interpolate function by function. */
export function pose(p: Pose, turn = 0): string {
  return `translate(${n(p.x)}px,${n(p.y)}px) rotate(${turn}deg) scale(${n(p.s)})`
}

const FLIGHT_MS = 600
const SETTLE_MS = 500
const MAX_WAIT_MS = 1000

let pending: { key: DateKey; kind: Kind; from: Rect; at: number } | null = null

export function launch(key: DateKey, kind: Kind, from: Rect, now = performance.now()): void {
  pending = { key, kind, from, at: now }
}

/** The tray position for this day and kind, once; null if nothing was sent. */
export function land(key: DateKey, kind: Kind, now = performance.now()): Rect | null {
  if (!pending || pending.key !== key || pending.kind !== kind) return null
  const { from, at } = pending
  pending = null
  return now - at > MAX_WAIT_MS ? null : from
}

/**
 * Keyframes that carry an element from the tray rect `from` to its pose `end`,
 * turning as it goes. `final` is the element's measured rect at `end`. With
 * `via`, it lands at that pose first and then settles into `end` (the jug
 * landing on a gym day shrinks from the centre to the plate's edge).
 */
export function flightFrames(from: Rect, final: Rect, end: Pose, via: Pose = end): { frames: Keyframe[]; duration: number } {
  const unit = final.width / end.s
  const start: Pose = {
    x: end.x + from.x + from.width / 2 - (final.x + final.width / 2),
    y: end.y + from.y + from.height / 2 - (final.y + final.height / 2),
    s: from.width / unit,
  }
  const settles = via !== end
  const duration = FLIGHT_MS + (settles ? SETTLE_MS : 0)
  const at = FLIGHT_MS / duration
  const frames: Keyframe[] = [
    { offset: 0, transform: pose(start, -180), easing: FLY },
    { offset: n(0.7 * at), transform: pose({ x: via.x, y: via.y - 6, s: via.s * 1.05 }), easing: FLY },
    settles ? { offset: at, transform: pose(via), easing: POP } : { offset: 1, transform: pose(end) },
  ]
  if (settles) frames.push({ offset: 1, transform: pose(end) })
  return { frames, duration }
}
