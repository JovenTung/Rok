// When a change happened, in milliseconds. Every change on this phone gets a stamp later
// than the one before, even two in the same millisecond or after the clock is set back,
// so sync can tell "changed again while it was being sent" from "unchanged".
//
// It's also later than every change already received from another phone (raise). The
// online copy keeps whichever change is later, so without that, a phone whose clock is
// behind would have its edits of a record it just received quietly ignored.

export interface Clock {
  (now?: number): number
  /** A change made somewhere else at `ms`: every stamp from now on is later than it. */
  raise(ms: number): void
}

export function createClock(): Clock {
  let last = 0
  const clock = ((now = Date.now()) => (last = Math.max(now, last + 1))) as Clock
  clock.raise = (ms) => {
    if (Number.isFinite(ms)) last = Math.max(last, ms)
  }
  return clock
}

/** The app's clock: every day, workout, exercise and plate change is stamped with it. */
export const stamp = createClock()
