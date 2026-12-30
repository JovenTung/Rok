import type { ReactNode } from 'react'
import { MONTHS, type YearMonth } from './monthMath'

interface Props {
  view: YearMonth
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onProfile: () => void
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export function MonthHeader({ view, canNext, onPrev, onNext, onProfile }: Props) {
  return (
    <header className="home-header">
      <h1 className="font-display text-[29px] leading-[44px] font-normal">{MONTHS[view.m]}</h1>
      <div className="flex">
        <button type="button" className="press icon-btn" aria-label="Previous month" onClick={onPrev}>
          <Icon>
            <path d="M15 5l-7 7 7 7" />
          </Icon>
        </button>
        <button type="button" className="press icon-btn" aria-label="Next month" disabled={!canNext} onClick={onNext}>
          <Icon>
            <path d="M9 5l7 7-7 7" />
          </Icon>
        </button>
        <button type="button" className="press icon-btn profile-btn" aria-label="Profile" onClick={onProfile}>
          <Icon>
            <path d="M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.9-3.7 3.9-5.6 7.5-5.6s6.6 1.9 7.5 5.6" />
          </Icon>
        </button>
      </div>
    </header>
  )
}
