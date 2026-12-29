import type { ReactNode } from 'react'
import { MONTHS, type YearMonth } from './monthMath'

interface Props {
  view: YearMonth
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onFlipTheme: () => void
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export function MonthHeader({ view, canNext, onPrev, onNext, onFlipTheme }: Props) {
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
        <button type="button" className="press icon-btn" aria-label="Switch between light and dark" onClick={onFlipTheme}>
          <svg className="theme-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="M12 3.6a8.4 8.4 0 0 1 0 16.8z" fill="currentColor" />
          </svg>
        </button>
      </div>
    </header>
  )
}
