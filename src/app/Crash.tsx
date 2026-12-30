import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { Barbell } from '../barbell/Barbell'
import { todayKey } from '../calendar/monthMath'
import { backupName, exportNow, saveFile } from '../storage/exportFile'

// Page not found and Something went wrong (PRD-next Part 4). Both ship in the first load
// on purpose: they have to work when the screen that crashed, or any file loaded later,
// doesn't. The plate that came off the bar is drawn with the red plate's colours.

function Fallen({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="fallen">
      <p className="fallen-name font-display" aria-hidden="true">
        Rok
      </p>
      <div className="fallen-bar">
        <Barbell plates={[]} month="fallen" />
      </div>
      <span className="fallen-plate" data-colour="red" aria-hidden="true">
        <span className="fallen-hub" />
        <span className="fallen-hole" />
        <span className="fallen-tab top-[4px]" />
        <span className="fallen-tab bottom-[4px]" />
      </span>
      <div className="fallen-foot">
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  )
}

export function NotFound() {
  return (
    <Fallen title="This page doesn’t exist" text="The link may be old or mistyped.">
      <button type="button" className="press fallen-go" onClick={() => location.assign('/')}>
        Open my calendar
      </button>
    </Fallen>
  )
}

export function CrashScreen() {
  // Read ahead: an iPhone only opens the Share sheet straight from a tap.
  const ready = useRef<Promise<string> | null>(null)
  const [note, setNote] = useState('')
  useEffect(() => {
    ready.current = exportNow()
    ready.current.catch(() => {})
  }, [])

  const save = async () => {
    setNote('')
    try {
      await saveFile(await (ready.current ?? exportNow()), backupName(todayKey()))
    } catch (err) {
      console.warn('Rok: could not export', err)
      setNote("Couldn't make the file. Try again.")
    }
  }

  return (
    <Fallen title="Something went wrong" text="Your training is still saved on this phone. Reload to carry on.">
      <button type="button" className="press fallen-go" onClick={() => location.reload()}>
        Reload
      </button>
      <button type="button" className="press fallen-export" onClick={save}>
        Export file
      </button>
      <p className="fallen-note" role="status">
        {note}
      </p>
    </Fallen>
  )
}

/** Shows Something went wrong instead of a blank screen when anything below it crashes. */
export class CrashBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }
  static getDerivedStateFromError() {
    return { crashed: true }
  }
  componentDidCatch(err: unknown) {
    console.error('Rok: something went wrong', err)
  }
  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children
  }
}
