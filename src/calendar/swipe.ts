/** Month step for a finished drag: swipe left for the next month, right for the previous; 0 for a tap or a vertical move. */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= 40 || Math.abs(dx) <= 1.5 * Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}
