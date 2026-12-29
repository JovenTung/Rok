import { EASE, play } from '../app/animate'

// Hold an exercise's name for 0.4 s to lift its row, then drag it up or down.
// A quick tap is left alone (it opens the options), and moving first lets the list
// scroll. Only transforms move; the new order is saved when the row is dropped.

const HOLD_MS = 400
const SLOP = 8
const EDGE = 48

export function holdToDrag(
  down: React.PointerEvent<HTMLElement>,
  row: HTMLElement,
  scroller: HTMLElement,
  /** Must update the DOM before returning (use flushSync). */
  onDrop: (from: number, to: number) => void,
): void {
  if (down.button !== 0 || !down.isPrimary) return
  const handle = down.currentTarget
  const pointerId = down.pointerId
  const x0 = down.clientX
  const y0 = down.clientY
  let y = y0
  let lifted = false
  let rows: HTMLElement[] = []
  let tops: number[] = []
  let from = -1
  let to = -1
  let scroll0 = 0
  let raf = 0

  const timer = window.setTimeout(lift, HOLD_MS)

  const offset = () => y - y0 + scroller.scrollTop - scroll0

  function layout() {
    const dy = offset()
    const h = rows[from].offsetHeight
    row.style.transform = `translateY(${dy}px) scale(1.02)`
    const mid = tops[from] + dy + h / 2
    to = 0
    rows.forEach((r, i) => {
      if (i !== from && tops[i] + r.offsetHeight / 2 < mid) to++
    })
    rows.forEach((r, i) => {
      if (i === from) return
      const shift = from < to && i > from && i <= to ? -h : from > to && i >= to && i < from ? h : 0
      r.style.transform = shift ? `translateY(${shift}px)` : ''
    })
  }

  function edgeScroll() {
    const box = scroller.getBoundingClientRect()
    const speed = y < box.top + EDGE ? -8 : y > box.bottom - EDGE ? 8 : 0
    if (speed) {
      scroller.scrollTop += speed
      layout()
    }
    raf = requestAnimationFrame(edgeScroll)
  }

  function lift() {
    lifted = true
    rows = [...scroller.querySelectorAll<HTMLElement>('[data-row]')]
    from = rows.indexOf(row)
    if (from < 0) return cleanup()
    to = from
    scroll0 = scroller.scrollTop
    tops = rows.map((r) => r.offsetTop)
    scroller.dataset.dragging = 'true'
    row.dataset.lifted = 'true'
    try {
      handle.setPointerCapture(pointerId)
    } catch {
      /* the pointer already went up */
    }
    document.addEventListener('touchmove', blockScroll, { passive: false })
    layout()
    raf = requestAnimationFrame(edgeScroll)
  }

  function blockScroll(e: TouchEvent) {
    e.preventDefault()
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    y = e.clientY
    if (!lifted) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP) cleanup()
      return
    }
    layout()
  }

  function up(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    if (!lifted) return cleanup()
    const dropTop = tops[from] + offset()
    // The click that follows a drop must not open the options.
    const swallow = (c: Event) => {
      c.stopPropagation()
      c.preventDefault()
    }
    window.addEventListener('click', swallow, { capture: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
    const a = from
    const b = to
    cleanup()
    if (a !== b) onDrop(a, b)
    // Settle from where it was let go into its new place.
    const settled = row.offsetTop
    play(row, [{ transform: `translateY(${dropTop - settled}px) scale(1.02)` }, { transform: 'none' }], { duration: 250, easing: EASE }, true)
  }

  function cancel(e: PointerEvent) {
    if (e.pointerId === pointerId) cleanup()
  }

  function cleanup() {
    clearTimeout(timer)
    cancelAnimationFrame(raf)
    document.removeEventListener('pointermove', move)
    document.removeEventListener('pointerup', up)
    document.removeEventListener('pointercancel', cancel)
    document.removeEventListener('touchmove', blockScroll)
    if (!lifted) return
    delete scroller.dataset.dragging
    delete row.dataset.lifted
    for (const r of rows) r.style.transform = ''
    lifted = false
  }

  document.addEventListener('pointermove', move)
  document.addEventListener('pointerup', up)
  document.addEventListener('pointercancel', cancel)
}
