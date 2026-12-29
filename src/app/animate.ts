// Motion helpers. Only transform and opacity are ever animated, and nothing
// here touches pointer-events, so taps always go through.
export const EASE = 'cubic-bezier(.16,1,.3,1)'
export const POP = 'cubic-bezier(.34,1.56,.64,1)'

const reduceQuery =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

export function reducedMotion(): boolean {
  return reduceQuery?.matches ?? false
}
