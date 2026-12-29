import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { Barbell } from '../barbell/Barbell'
import { barbellPlates, countsLine, monthCounts } from '../calendar/counts'
import { MonthGrid } from '../calendar/MonthGrid'
import { MonthHeader } from '../calendar/MonthHeader'
import { addMonths, dayKey, monthOf, sameMonth, todayKey, type YearMonth } from '../calendar/monthMath'
import { repository } from '../storage/repository'
import type { DateKey } from '../storage/types'
import { LogTray, trayHeading } from '../tray/LogTray'
import { applyTheme, nextThemeSetting, resolveTheme, systemIsDark } from './theme'

const index = (ym: YearMonth) => ym.y * 12 + ym.m

export function Home() {
  const repo = repository()
  const store = useSyncExternalStore(repo.subscribe, repo.getDays)
  const [today] = useState(() => todayKey())
  const [view, setView] = useState<YearMonth>(() => monthOf(today))
  const [selected, setSelected] = useState<DateKey>(today)

  const thisMonth = monthOf(today)
  const canNext = index(view) < index(thisMonth)

  const go = (delta: number) => {
    const next = addMonths(view, delta)
    if (index(next) > index(thisMonth)) return
    setView(next)
    setSelected(sameMonth(next, thisMonth) ? today : dayKey(next, 1))
  }

  const flipTheme = () => {
    const dark = systemIsDark()
    const next = nextThemeSetting(store.settings.theme, dark)
    repo.setThemeSetting(next)
    applyTheme(resolveTheme(next, dark), true)
  }

  const onSelect = useCallback((k: DateKey) => setSelected(k), [])
  const plates = useMemo(() => barbellPlates(store.days, view), [store.days, view])
  const counts = useMemo(() => monthCounts(store.days, view), [store.days, view])

  return (
    <div className="home">
      <MonthHeader view={view} canNext={canNext} onPrev={() => go(-1)} onNext={() => go(1)} onFlipTheme={flipTheme} />
      <Barbell plates={plates} />
      <div className="counts">
        <p className="text-[17px] font-medium">{countsLine(counts)}</p>
        <button type="button" className="press flex h-11 items-center gap-2 px-2 text-[17px] font-semibold">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 19v-5M12 19V9M19 19V5" />
          </svg>
          Progress
        </button>
      </div>
      <MonthGrid view={view} days={store.days} selected={selected} today={today} onSelect={onSelect} />
      <div className="home-spacer" />
      <LogTray dayKey={selected} heading={trayHeading(selected, today)} log={store.days[selected]} />
    </div>
  )
}
