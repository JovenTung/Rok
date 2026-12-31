import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Barbell } from '../barbell/Barbell'
import { barbellPlates, countsLine, monthCounts } from '../calendar/counts'
import { MonthGrid } from '../calendar/MonthGrid'
import { MonthHeader } from '../calendar/MonthHeader'
import { monthOf, todayKey } from '../calendar/monthMath'
import { PlatesSheet } from '../plates/PlatesSheet'
import { SplitChooser } from '../plates/SplitChooser'
import { activePlates, plateLookup } from '../storage/plates'
import { repository } from '../storage/repository'
import type { DateKey } from '../storage/types'
import { ClearDaySheet, type ClearAsk } from '../tray/ClearDaySheet'
import { launch, type Rect } from '../tray/flight'
import { LogTray, trayHeading } from '../tray/LogTray'
import { hintSeen, markHintSeen, thisDevice, wantsInstallHint } from './install'
import { InstallHint } from './InstallHint'
import { useLazySheet } from './Sheet'
import { clearSignIn, signInAsked } from './signIn'
import { canGoNext, goMonth, rollToday, type Nav } from './nav'
import { useProgress } from './useProgress'
import { useScreens } from './useScreens'
import { useWorkout } from './useWorkout'

function startNav(): Nav {
  const today = todayKey()
  return { today, selected: today, view: monthOf(today) }
}

export function Home() {
  const repo = repository()
  const store = useSyncExternalStore(repo.subscribe, repo.getDays)
  const setCounts = useSyncExternalStore(repo.subscribe, repo.getSetCounts)
  const [nav, setNav] = useState(startNav)
  const { today, selected, view } = nav

  // Plates: one lookup per plate list, so day cells keep their memoised plate objects.
  const lookup = useMemo(() => plateLookup(store.types), [store.types])
  const trayPlates = useMemo(() => activePlates(store), [store.types]) // eslint-disable-line react-hooks/exhaustive-deps

  // First open with nothing logged: choose a split. Shown only if that was true at start.
  const [askedSplit] = useState(() => !store.settings.splitChosen && Object.keys(store.days).length === 0)
  const choosing = askedSplit && !store.settings.splitChosen
  // "I already use Rok" (the chooser, or the front page): the Backup sheet, over the chooser.
  const signIn = useLazySheet(() => import('../profile/BackupSheet').then((m) => m.TopBackupSheet))
  useEffect(() => {
    if (!signInAsked()) return
    clearSignIn()
    void signIn.show()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [editing, setEditing] = useState(false)
  // On an iPhone not yet installed: the install hint, once, after the split chooser.
  const [hinting, setHinting] = useState(() => wantsInstallHint(thisDevice(), hintSeen()))
  const hint = hinting && !choosing && !signIn.open
  const endHint = () => {
    markHintSeen()
    flushSync(() => setHinting(false))
  }
  const pencil = useRef<HTMLButtonElement>(null)
  // Your plates opens from the tray's pencil or the profile's Plates row; focus goes back there.
  const platesFromScreen = useRef(false)
  const closeSheet = useCallback(() => {
    // The screen behind stops being inert first, or the pencil can't take focus.
    flushSync(() => setEditing(false))
    if (!platesFromScreen.current) pencil.current?.focus({ preventScroll: true })
    platesFromScreen.current = false
  }, [])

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

  const workout = useWorkout(selected, !!store.days[selected]?.gym, (date) => setNav((n) => ({ ...n, selected: date, view: monthOf(date) })))
  const progress = useProgress()
  // Profile, Exercises, one exercise and Privacy. They can open a workout, Progress on a
  // lift, or Your plates over themselves.
  const screens = useScreens({
    openWorkout: (date) => workout.openDate(date),
    openChart: (id) => progress.open(id),
    openPlates: () => {
      platesFromScreen.current = true
      setEditing(true)
    },
  })
  const overScreens = !!workout.shown?.open || !!progress.shown?.open
  const away = overScreens || screens.open
  // Back to the calendar: focus returns to the button that opened what was over it.
  const wasAway = useRef(false)
  const opener = useRef<string>('.tray-cta')
  useEffect(() => {
    if (wasAway.current && !away) document.querySelector<HTMLElement>(opener.current)?.focus({ preventScroll: true })
    wasAway.current = away
  }, [away])
  // Back from a workout or Progress: Progress reads again if the workout changed anything.
  const wasOver = useRef(false)
  useEffect(() => {
    if (wasOver.current && !overScreens) progress.refresh()
    wasOver.current = overScreens
  }, [overScreens]) // eslint-disable-line react-hooks/exhaustive-deps

  // Taking the plate off a day with sets deletes them, so it asks first.
  const [ask, setAsk] = useState<ClearAsk | null>(null)
  const endAsk = (clear: boolean) => {
    const a = ask
    if (!a) return
    flushSync(() => setAsk(null))
    if (clear) {
      void repo.removeWorkout(a.date).catch((err) => console.warn('Rok: could not clear the day', err))
      if (repo.getDays().days[a.date]?.gym === a.plateId) repo.tapGym(a.date, a.plateId)
    }
    document.querySelector<HTMLElement>(`[data-pick="${CSS.escape(a.plateId)}"]`)?.focus({ preventScroll: true })
  }

  const go = useCallback((delta: number) => setNav((n) => goMonth(n, delta)), [])
  const onSelect = useCallback((k: DateKey) => setNav((n) => (n.selected === k ? n : { ...n, selected: k })), [])

  // The store changes during the tap, so the calendar redraws before the next paint;
  // the plate or jug is handed to the day first so it can fly there.
  const onTapGym = (id: string, from: Rect) => {
    const sets = repo.getSetCounts()[selected]
    if (sets && repo.getDays().days[selected]?.gym === id) {
      setAsk({ date: selected, plateId: id, plateName: lookup(id)?.name ?? '', sets })
      return
    }
    if (repo.getDays().days[selected]?.gym !== id) launch(selected, 'plate', from)
    repo.tapGym(selected, id)
  }
  const onToggleBoulder = (from: Rect) => {
    if (!repo.getDays().days[selected]?.boulder) launch(selected, 'jug', from)
    repo.toggleBoulder(selected)
  }

  const plates = useMemo(
    () => barbellPlates(store.days, view).map((p) => ({ key: p.key, colour: lookup(p.type)!.colour })),
    [store.days, view, lookup],
  )
  const counts = useMemo(() => monthCounts(store.days, view), [store.days, view])

  return (
    <>
    <div className="home" inert={editing || choosing || hint || ask !== null || away || signIn.open} data-away={away}>
      <MonthHeader view={view} canNext={canGoNext(nav)} onPrev={() => go(-1)} onNext={() => go(1)}
        onProfile={() => {
          opener.current = '.profile-btn'
          screens.push('profile')
        }}
      />
      <Barbell plates={plates} month={`${view.y}-${view.m}`} />
      <div className="counts">
        <p className="text-[17px] font-medium">{countsLine(counts)}</p>
        <button
          type="button"
          className="press progress-btn flex h-11 items-center gap-2 px-2 text-[17px] font-semibold"
          onClick={() => {
            opener.current = '.progress-btn'
            progress.open()
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 19v-5M12 19V9M19 19V5" />
          </svg>
          Progress
        </button>
      </div>
      <MonthGrid view={view} days={store.days} lookup={lookup} selected={selected} today={today} onSelect={onSelect} onSwipe={go} />
      <div className="home-spacer" />
      <LogTray
        heading={trayHeading(selected, today, lookup(store.days[selected]?.gym))}
        log={store.days[selected]}
        plates={trayPlates}
        onTapGym={onTapGym}
        onToggleBoulder={onToggleBoulder}
        onEditPlates={() => setEditing(true)}
        sets={setCounts[selected]}
        onOpenWorkout={() => {
          opener.current = '.tray-cta'
          workout.open()
        }}
        pencilRef={pencil}
      />
    </div>
    {screens.list.map((s, i) => (
      <s.Screen
        key={s.key}
        open={s.open}
        covered={overScreens || screens.list.slice(i + 1).some((t) => t.open)}
        blocked={editing}
        arg={s.arg}
        data={s.data}
        nav={screens.nav}
      />
    ))}
    <PlatesSheet open={editing} store={store} onClose={closeSheet} />
    <ClearDaySheet ask={ask} onClear={() => endAsk(true)} onKeep={() => endAsk(false)} />
    <InstallHint open={hint} onDone={endHint} />
    {workout.shown && workout.Screen && (
      <workout.Screen
        key={workout.shown.key}
        data={workout.shown.data}
        open={workout.shown.open}
        instant={workout.shown.instant}
        onBack={workout.back}
        backLabel={screens.open ? 'Back to the exercise' : undefined}
      />
    )}
    {progress.shown && progress.Screen && (
      <progress.Screen
        key={progress.shown.key}
        data={progress.shown.data}
        open={progress.shown.open}
        store={store}
        onBack={progress.back}
        initial={progress.shown.initial}
        backLabel={progress.shown.initial ? 'Back to the exercise' : undefined}
      />
    )}
    {askedSplit && (
      <SplitChooser
        open={choosing}
        covered={signIn.open}
        onOwn={() => {
          repo.markSplitChosen()
          setEditing(true)
        }}
        onSignIn={() => void signIn.show()}
      />
    )}
    {signIn.node}
    </>
  )
}
