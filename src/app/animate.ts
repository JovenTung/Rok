// Motion helpers. Only transform and opacity are ever animated, and nothing
// here touches pointer-events, so taps always go through.
export const EASE = 'cubic-bezier(.16,1,.3,1)'
export const POP = 'cubic-bezier(.34,1.56,.64,1)'
/** The prototype's drop curve for a plate or jug landing on a day. */
export const FLY = 'cubic-bezier(.3,.7,.3,1)'

const reduceQuery =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

export function reducedMotion(): boolean {
  return reduceQuery?.matches ?? false
}

const playing = new WeakMap<Element, Animation>()

/** Stops whatever play() last started on this element, leaving it at its end state. */
export function cancel(el: Element): void {
  playing.get(el)?.cancel()
  playing.delete(el)
}

/** True while an animation started by play() is still moving this element. */
export function isPlaying(el: Element): boolean {
  return playing.get(el)?.playState === 'running'
}

/**
 * Plays keyframes on an element, replacing anything play() started on it before,
 * so a new tap always wins. With Reduce Motion on it does nothing: the element is
 * already at its end state. `raise` lifts the element above its neighbours while
 * it moves (a stacking change, not an animated property).
 */
export function play(
  el: HTMLElement,
  frames: Keyframe[],
  opts: KeyframeAnimationOptions,
  raise = false,
): Animation | null {
  cancel(el)
  el.style.zIndex = raise ? '5' : ''
  if (reducedMotion()) {
    el.style.zIndex = ''
    return null
  }
  const anim = el.animate(frames, opts)
  playing.set(el, anim)
  anim.onfinish = () => {
    if (playing.get(el) !== anim) return
    playing.delete(el)
    el.style.zIndex = ''
  }
  return anim
}
