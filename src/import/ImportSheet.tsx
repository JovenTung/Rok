import { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet, type SheetProps } from '../app/Sheet'
import { MONTHS } from '../calendar/monthMath'
import { activePlates } from '../storage/plates'
import { repository } from '../storage/repository'
import type { DateKey } from '../storage/types'
import { kgText } from '../workout/prefill'
import { forget } from '../workout/session'
import { perSideKg, planImport, previewOf, readStrong, type Preview, type StrongFile } from './strong'
import '../styles/import.css'

// Import from Strong (PRD F7, PRD-next Part 2), from the profile, in the Backup sheet's
// style. The CSV is read on the phone and nothing is uploaded. A preview comes first: how
// much is in the file, which plate each Strong workout goes to, and for each barbell lift
// whether its weights are the total or per side. Nothing is written until Import.

interface Loaded {
  file: StrongFile
  preview: Preview
  saved: Map<DateKey, number>
}

const dayText = (k: DateKey) => `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3)} ${k.slice(0, 4)}`
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`

export function ImportSheet({ open, onClose }: SheetProps) {
  const repo = repository()
  const picker = useRef<HTMLInputElement>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [plates, setPlates] = useState<Record<string, string>>({})
  const [perSide, setPerSide] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const active = useMemo(() => activePlates(repo.getDays()), [repo, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) return
    setLoaded(null)
    setDone(null)
    setNote('')
    setBusy(false)
  }, [open])

  const read = async (picked: File | undefined) => {
    if (!picked) return
    setNote('')
    try {
      const file = readStrong(await picked.text())
      if (!file || file.sessions.length === 0) return setNote("That file isn't a Strong export, or it has no sets.")
      const store = await repo.workouts()
      const dates = [...new Set(file.sessions.map((s) => s.date))]
      const saved = new Map<DateKey, number>()
      const found = await Promise.all(dates.map((d) => store.load(d)))
      found.forEach((w, i) => w && saved.set(dates[i], w.updatedAt))
      const preview = previewOf(file, repo.getDays(), store.exercises(), saved)
      setPlates(preview.plates)
      setPerSide(new Set())
      setLoaded({ file, preview, saved })
    } catch (err) {
      console.warn('Rok: could not read that file', err)
      setNote("Couldn't read that file. Try exporting it from Strong again.")
    }
  }

  const go = async () => {
    if (!loaded || busy) return
    setBusy(true)
    setNote('')
    try {
      const store = await repo.workouts()
      const now = Date.now()
      let n = 0
      const plan = planImport(loaded.file, repo.getDays(), store.exercises(), loaded.saved, { plates, perSide }, now, () => `s${now.toString(36)}${(n++).toString(36)}`)
      await repo.importStrong(plan)
      // Prepared workouts hold "last" and "best" from before.
      forget()
      setDone(plan.workouts.length)
      setLoaded(null)
    } catch (err) {
      console.warn('Rok: could not import', err)
      setNote("Couldn't import. Nothing was changed.")
    } finally {
      setBusy(false)
    }
  }

  const p = loaded?.preview
  const importing = p ? p.days - p.byHand : 0

  return (
    <Sheet open={open} title="Import from Strong" closeLabel={p ? 'Cancel' : 'Done'} onClose={onClose}>
      {done !== null ? (
        <p className="sheet-text" role="status">
          Imported {count(done, 'day')}. They’re on your calendar now.
        </p>
      ) : p && loaded ? (
        <div className="imp">
          <p className="sheet-text">
            {count(p.days, 'day')} and {count(p.sets, 'set')}, {dayText(p.first)} to {dayText(p.last)}.
          </p>
          {(p.byHand > 0 || p.newExercises > 0 || loaded.file.warmUps > 0 || loaded.file.leftOut > 0) && (
            <ul className="imp-notes">
              {p.byHand > 0 && (
                <li>
                  {count(p.byHand, 'day')} you logged here {p.byHand === 1 ? 'stays as it is' : 'stay as they are'}.
                </li>
              )}
              {p.newExercises > 0 && <li>{count(p.newExercises, 'new exercise')} will be added.</li>}
              {loaded.file.warmUps > 0 && (
                <li>
                  {count(loaded.file.warmUps, 'warm-up set')} {loaded.file.warmUps === 1 ? 'is' : 'are'} left out.
                </li>
              )}
              {loaded.file.leftOut > 0 && <li>{count(loaded.file.leftOut, 'set')} with no reps or a weight below 0 can’t be imported.</li>}
            </ul>
          )}

          <h3 className="sheet-sub">Workouts go to</h3>
          {p.names.map(({ name, count: n }) => (
            <div key={name} className="imp-group" role="group" aria-label={`${name}, ${count(n, 'workout')}`}>
              <p className="imp-name">
                {name} <span className="imp-count">{n}</span>
              </p>
              <div className="chips imp-chips">
                {active.map((plate) => (
                  <button
                    key={plate.id}
                    type="button"
                    className="press chip"
                    aria-pressed={plates[name] === plate.id}
                    onClick={() => setPlates((cur) => ({ ...cur, [name]: plate.id }))}
                  >
                    {plate.name}
                  </button>
                ))}
              </div>
            </div>
          ))}

          {p.barbell.length > 0 && (
            <>
              <h3 className="sheet-sub">Barbell weights in the file are</h3>
              {p.barbell.map(({ name, example }) => {
                const side = perSide.has(name)
                const flip = (on: boolean) =>
                  setPerSide((cur) => {
                    const next = new Set(cur)
                    if (on) next.add(name)
                    else next.delete(name)
                    return next
                  })
                return (
                  <div key={name} className="imp-group" role="group" aria-label={name}>
                    <p className="imp-name">{name}</p>
                    <div className="chips imp-chips">
                      <button type="button" className="press chip" aria-pressed={!side} onClick={() => flip(false)}>
                        Total, {kgText(example)}
                      </button>
                      <button type="button" className="press chip" aria-pressed={side} onClick={() => flip(true)}>
                        Per side, {kgText(perSideKg(example))} total
                      </button>
                    </div>
                  </div>
                )
              })}
            </>
          )}

          <button type="button" className="press imp-go" disabled={busy || importing === 0} onClick={go}>
            {importing === 0 ? 'Nothing to import' : `Import ${count(importing, 'day')}`}
          </button>
        </div>
      ) : (
        <>
          <p className="sheet-text">In Strong, export your data as a CSV file, then choose it here. It’s read on this phone and nothing is uploaded.</p>
          <div className="chips">
            <button type="button" className="press chip" onClick={() => picker.current?.click()}>
              Choose file
            </button>
            <input
              ref={picker}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                void read(e.currentTarget.files?.[0])
                e.currentTarget.value = ''
              }}
            />
          </div>
        </>
      )}
      <p className="sheet-note" role="status">
        {note}
      </p>
    </Sheet>
  )
}
