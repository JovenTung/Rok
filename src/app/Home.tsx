import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Barbell } from '../barbell/Barbell'
import { barbellPlates, countsLine, monthCounts } from '../calendar/counts'
import { MonthGrid } from '../calendar/MonthGrid'
import { MonthHeader } from '../calendar/MonthHeader'
import { monthOf, todayKey } from '../calendar/monthMath'
import { repository } from '../storage/repository'
import type { DateKey, GymType } from '../storage/types'
import { launch, type Rect } from '../tray/flight'
import { LogTray, trayHeading } from '../tray/LogTray'
import { canGoNext, goMonth, rollToday, type Nav } from './nav'
import { applyTheme, nextThemeSetting, resolveTheme, systemIsDark } from './theme'

function startNav(): Nav {
  const today = todayKey()
  return { today, selected: today, view: monthOf(today) }
}

export function Home() {
  const repo = repository()
  const store = useSyncExternalStore(repo.subscribe, repo.getDays)
  const [nav, setNav] = useState(startNav)
  const { today, selected, view } = nav

  // "Today" moves on when the app comes back to the front after midnight.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') setNav((n) => rollToday(n, todayKey()))
    }
    document.addEventListener('visibilitychange', check)
    addEventListener('pageshow', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      removeEventListener('pageshow', check)
    }
  }, [])

  const go = useCallback((delta: number) => setNav((n) => goMonth(n, delta)), [])
  const onSelect = useCallback((k: DateKey) => setNav((n) => (n.selected === k ? n : { ...n, selected: k })), [])

  // The store changes during the tap, so the calendar redraws before the next paint;
  // the plate or jug is handed to the day first so it can fly there.
  const onTapGym = (type: GymType, from: Rect) => {
    if (repo.getDays().days[selected]?.gym !== type) launch(selected, 'plate', from)
    repo.tapGym(selected, type)
  }
  const onToggleBoulder = (from: Rect) => {
    if (!repo.getDays().days[selected]?.boulder) launch(selected, 'jug', from)
    repo.toggleBoulder(selected)
  }

  const flipTheme = () => {
    const dark = systemIsDark()
    const next = nextThemeSetting(store.settings.theme, dark)
    repo.setThemeSetting(next)
    applyTheme(resolveTheme(next, dark), true)
  }

  const plates = useMemo(() => barbellPlates(store.days, view), [store.days, view])
  const counts = useMemo(() => monthCounts(store.days, view), [store.days, view])

  return (
    <div className="home">
      <MonthHeader view={view} canNext={canGoNext(nav)} onPrev={() => go(-1)} onNext={() => go(1)} onFlipTheme={flipTheme} />
      <Barbell plates={plates} month={`${view.y}-${view.m}`} />
      <div className="counts">
        <p className="text-[17px] font-medium">{countsLine(counts)}</p>
        <button type="button" className="press flex h-11 items-center gap-2 px-2 text-[17px] font-semibold">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 19v-5M12 19V9M19 19V5" />
          </svg>
          Progress
        </button>
      </div>
      <MonthGrid view={view} days={store.days} selected={selected} today={today} onSelect={onSelect} onSwipe={go} />
      <div className="home-spacer" />
      <LogTray
        heading={trayHeading(selected, today)}
        log={store.days[selected]}
        onTapGym={onTapGym}
        onToggleBoulder={onToggleBoulder}
      />
    </div>
  )
}
