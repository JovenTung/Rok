import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { EASE, play } from './animate'

// A screen from the profile (profile, exercises, one exercise, privacy). It slides in from
// the right as it appears and away when closed (screens.css); while another screen or a
// sheet is over it, it steps back and can't be reached. Coming back, focus returns to
// whatever had it, such as the row that opened the next screen.

interface Props {
  open: boolean
  /** Another screen is over it: it steps back and hides. */
  covered: boolean
  /** A sheet is over it: it stays put, but can't be reached. */
  blocked?: boolean
  label: string
  className?: string
  children: ReactNode
}

export function Frame({ open, covered, blocked = false, label, className = '', children }: Props) {
  const root = useRef<HTMLElement>(null)
  const last = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const el = root.current!
    el.focus({ preventScroll: true })
    play(el, [{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 500, easing: EASE })
  }, [])

  useEffect(() => {
    if (covered || blocked || !open) return
    const el = last.current
    if (el?.isConnected && root.current?.contains(el)) el.focus({ preventScroll: true })
  }, [covered, blocked, open])

  return (
    <section
      ref={root}
      tabIndex={-1}
      className={`screen ${className}`}
      data-open={open}
      data-covered={covered}
      inert={!open || covered || blocked}
      aria-hidden={!open}
      aria-label={label}
      onFocus={(e) => {
        if (e.target !== root.current) last.current = e.target as HTMLElement
      }}
      // Safari doesn't focus a button when it's tapped, so remember what was tapped too.
      onClickCapture={(e) => {
        const hit = (e.target as HTMLElement).closest<HTMLElement>('button, a, input')
        if (hit) last.current = hit
      }}
    >
      {children}
    </section>
  )
}

const Chevron = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" />
  </svg>
)

/** Back, then the title: Bungee for a place (PROFILE), Space Grotesk for a thing (an exercise's name). */
export function ScreenHeader({ title, onBack, backLabel, plain = false, children }: { title: string; onBack: () => void; backLabel: string; plain?: boolean; children?: ReactNode }) {
  return (
    <header className="screen-header">
      <button type="button" className="press icon-btn" aria-label={backLabel} onClick={onBack}>
        <Chevron />
      </button>
      <h1 className={plain ? 'screen-title screen-title-plain' : 'screen-title font-display'}>{title}</h1>
      {children}
    </header>
  )
}
