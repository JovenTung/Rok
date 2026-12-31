import { useEffect, useMemo, useRef, useState, type MouseEvent as TapEvent, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { isIOS, markHintSeen, thisDevice } from '../app/install'
import { askSignIn } from '../app/signIn'
import { applyTheme, watchSystemTheme } from '../app/theme'
import { Barbell } from '../barbell/Barbell'
import { countsLine } from '../calendar/counts'
import { DayCell } from '../calendar/DayCell'
import { WEEKDAYS } from '../calendar/monthMath'
import { STORE_KEY } from '../storage/days'
import { repository, SETS_KEY } from '../storage/repository'
import { canSync } from '../sync/status'
import { launch } from '../tray/flight'
import { JugLarge } from '../tray/Jug'
import { TrayPlate } from '../tray/Plate'
import { DEMO_PLATES, DEMO_START, demoBar, demoCounts, demoLogs, demoPlate, demoTap, demoWeek, inAppBrowser, mainButton, type DemoPick, type MainButton } from './demo'
import { HomeScreenSteps } from './HomeScreenSteps'
import '../styles/front.css'

// The front page for new visitors (PRD-next Part 5), as in design/screens/front-page*.png.
// It sits over the app, which isn't even started until the visitor leaves: then the app
// draws underneath and this slides up out of the way. Nothing here is ever saved.

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
declare global {
  interface Window {
    /** Kept by the script in index.html if the browser offered to install before this loaded. */
    rokInstall?: InstallPrompt
  }
}

const COMPUTER = '(min-width: 1100px)'
const PHONE = '(hover: none) and (pointer: coarse)'
const LABEL: Record<MainButton, string> = { 'home-screen': 'Add to Home Screen', install: 'Install Rok', start: 'Start using Rok' }
const noop = () => {}

/** front: showing · starting: the app draws underneath · leaving: sliding away · gone */
type Stage = 'front' | 'starting' | 'leaving' | 'gone'

/** What Rok has saved on this device: the days, and the set counts. */
function saved(): (string | null)[] {
  try {
    return [localStorage.getItem(STORE_KEY), localStorage.getItem(SETS_KEY)]
  } catch {
    return []
  }
}

/**
 * The second tap of a double tap would land on whatever this page uncovered, such as a split to
 * choose. So for half a second, the next click goes nowhere if it's within 40 px of the one that
 * left. Any other tap goes straight through, and ends the wait.
 */
function swallowRepeat(x: number, y: number) {
  const next = (e: MouseEvent) => {
    removeEventListener('click', next, true)
    if (Math.hypot(e.clientX - x, e.clientY - y) > 40) return
    e.preventDefault()
    e.stopPropagation()
  }
  addEventListener('click', next, true)
  setTimeout(() => removeEventListener('click', next, true), 500)
}

export function FrontPage({ welcome, children }: { welcome: boolean; children: ReactNode }) {
  const [stage, setStage] = useState<Stage>('front')
  const [device] = useState(thisDevice)
  const [phone] = useState(() => matchMedia(PHONE).matches)
  const [wide, setWide] = useState(() => matchMedia(COMPUTER).matches)
  const [install, setInstall] = useState<InstallPrompt | null>(() => window.rokInstall ?? null)
  // A phone browser that can still offer to install keeps room for "Use it in this browser",
  // so nothing moves under a finger when the offer comes, or once it's used.
  const [mayOffer] = useState(() => phone && 'BeforeInstallPromptEvent' in window)
  const [steps, setSteps] = useState(false)
  const main = mainButton(device, { canInstall: !!install, phone })
  const goRef = useRef<HTMLButtonElement>(null)
  // The app read these when it started, before this page showed.
  const [seen] = useState(saved)

  const [week] = useState(() => demoWeek(new Date()))
  const [demo, setDemo] = useState(DEMO_START)
  const logs = useMemo(() => demoLogs(demo, week), [demo, week])
  const bar = useMemo(() => demoBar(demo, week), [demo, week])

  const showing = stage !== 'gone'
  useEffect(() => {
    if (!showing) return
    const layout = matchMedia(COMPUTER)
    const relayout = () => {
      // The two layouts are different trees, so focus is carried across by name, such as when
      // an iPad turns.
      const at = document.activeElement
      const key = at instanceof HTMLElement && at.closest('.front-page') ? at.dataset.focus : undefined
      flushSync(() => setWide(layout.matches))
      if (key) document.querySelector<HTMLElement>(`.front-page [data-focus="${key}"]`)?.focus({ preventScroll: true })
    }
    layout.addEventListener('change', relayout)
    const offered = (e: Event) => {
      e.preventDefault()
      setInstall(e as InstallPrompt)
    }
    const installed = () => setInstall(null)
    addEventListener('beforeinstallprompt', offered)
    addEventListener('appinstalled', installed)
    const unwatch = watchSystemTheme((dark) => {
      if (repository().getDays().settings.theme === 'system') applyTheme(dark ? 'dark' : 'light', true)
    })
    return () => {
      layout.removeEventListener('change', relayout)
      removeEventListener('beforeinstallprompt', offered)
      removeEventListener('appinstalled', installed)
      unwatch()
    }
  }, [showing])

  // Leaving: the app draws underneath first, then this slides up; taps go straight through.
  useEffect(() => {
    if (stage === 'starting') {
      let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setStage('leaving'))))
      return () => cancelAnimationFrame(frame)
    }
    if (stage === 'leaving') {
      // Into the chooser itself, as a sheet takes focus, so a second Enter can't choose a split.
      // After "I already use Rok", the Backup sheet takes it as it opens.
      if (!document.querySelector('.sheet[data-open="true"]')) document.querySelector<HTMLElement>('.chooser[data-open="true"]')?.focus({ preventScroll: true })
      const done = setTimeout(() => setStage('gone'), 700)
      return () => clearTimeout(done)
    }
  }, [stage])

  const leave = (e?: TapEvent) => {
    if (stage !== 'front') return
    // Choosing the browser over the Home Screen here answers the one-time install hint.
    if (!welcome && isIOS(device)) markHintSeen()
    // Rok was used in another tab, or in the installed app, while this page was open. The app
    // still holds what was saved before, so start it again from what's saved now: the old copy
    // must never be saved over newer days.
    if (saved().some((v, i) => v !== seen[i])) return location.replace('/')
    if (e && e.detail > 0) swallowRepeat(e.clientX, e.clientY)
    setStage('starting')
  }

  const go = (e: TapEvent) => {
    if (main === 'home-screen') setSteps(true)
    else if (main === 'install' && install) {
      install.prompt().catch(noop)
      // Each offer can be shown once; after that the button starts here instead.
      window.rokInstall = undefined
      setInstall(null)
    } else leave(e)
  }

  const closeSteps = () => {
    // The page stops being inert first, or the button can't take focus back.
    flushSync(() => setSteps(false))
    goRef.current?.focus({ preventScroll: true })
  }

  const tap = (pick: DemoPick, button: HTMLElement) => {
    const next = demoTap(demo, pick)
    // The plate or jug flies from the tray to its day, as on the calendar.
    launch(week[next.days.length - 1], pick === 'jug' ? 'jug' : 'plate', button.querySelector('[data-fly]')!.getBoundingClientRect())
    setDemo(next)
  }

  const intro = (
    <div className="front-intro">
      <h1>Load the bar every time you train.</h1>
      <p>Rok is a training calendar for the gym and the climbing wall. Log your sets and reps, and see your lifts go up.</p>
    </div>
  )

  const barbell = (
    <div className="front-bar">
      <Barbell plates={bar} month={String(demo.week)} />
    </div>
  )

  const thisWeek = (
    <>
      <p className="front-count" aria-live="polite">
        {countsLine(demoCounts(demo))}
      </p>
      {/* Drawn with the calendar's own day cells. The count above says the same in words. */}
      <div className="front-days" inert>
        <div className="front-weekdays">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d.slice(0, 3)}</span>
          ))}
        </div>
        <div className="front-week">
          {week.map((k, i) => (
            <DayCell
              key={i}
              dayKey={k}
              day={+k.slice(8)}
              log={logs[k]}
              plate={demoPlate(logs[k]?.gym ?? null)}
              selected={false}
              isToday={false}
              disabled={false}
              onSelect={noop}
            />
          ))}
        </div>
      </div>
    </>
  )

  const picks = (
    <>
      <h2 className="front-try">Tap a plate to try it</h2>
      <div className="tray-picks">
        {DEMO_PLATES.map((p) => (
          <button key={p.id} type="button" className="press tray-pick" data-focus={p.id} onClick={(e) => tap(p.id as DemoPick, e.currentTarget)}>
            <span className="tray-spot">
              <span className="tray-disc" data-fly>
                <span className="tray-plate">
                  <TrayPlate colour={p.colour} />
                </span>
              </span>
            </span>
            <span className="tray-name">{p.name}</span>
          </button>
        ))}
        <button type="button" className="press tray-pick" data-focus="jug" onClick={(e) => tap('jug', e.currentTarget)}>
          <span className="tray-jug-box">
            <span className="tray-jug">
              <span className="block" data-fly>
                <JugLarge />
              </span>
            </span>
          </span>
          <span className="tray-name">Boulder</span>
        </button>
      </div>
    </>
  )

  // "Use it in this browser" only where the main button does something else.
  const here = main !== 'start' && (
    <button type="button" className="press front-link" data-focus="here" onClick={leave}>
      Use it in this browser
    </button>
  )
  // Signing in happens in the app, over the split chooser: this page slides away first.
  const signIn = canSync && (
    <button
      type="button"
      className="press front-link front-sign-in"
      data-focus="sign-in"
      onClick={(e) => {
        if (stage === 'front') askSignIn()
        leave(e)
      }}
    >
      I already use Rok
    </button>
  )
  const actions = (
    <div className="front-actions">
      <button ref={goRef} type="button" className="press front-go" data-focus="go" onClick={go}>
        {LABEL[main]}
      </button>
      {wide ? (
        here || <p className="front-note">It’s made for your phone, so open this page there if you can.</p>
      ) : (
        (here || mayOffer || signIn) && (
          <div className="front-links">
            {here}
            {signIn}
          </div>
        )
      )}
    </div>
  )

  const page = wide ? (
    <main className="front-page" data-layout="computer" inert={steps}>
      <header className="front-head">
        <p className="front-logo">Rok</p>
        {signIn}
      </header>
      <div className="front-left">
        {intro}
        {actions}
      </div>
      <div className="front-right">
        {thisWeek}
        <section className="front-tray">{picks}</section>
      </div>
      {barbell}
    </main>
  ) : (
    <main className="front-page" data-layout="phone" inert={steps}>
      <header className="front-head">
        <p className="front-logo">Rok</p>
      </header>
      {intro}
      {barbell}
      {thisWeek}
      <section className="front-tray">
        {picks}
        {actions}
      </section>
    </main>
  )

  return (
    <>
      {stage !== 'front' && children}
      {showing &&
        createPortal(
          <div className="front" data-open={stage === 'front' || stage === 'starting'} inert={stage !== 'front'}>
            {page}
            <HomeScreenSteps open={steps} inApp={inAppBrowser(device.userAgent)} onClose={closeSteps} />
          </div>,
          document.body,
        )}
    </>
  )
}
