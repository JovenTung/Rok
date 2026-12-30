import { useEffect, useRef, useState } from 'react'
import { Frame, ScreenHeader } from '../app/Screen'
import type { ScreenProps } from '../app/useScreens'
import { repository } from '../storage/repository'
import type { TopSet } from '../storage/types'
import type { WorkoutStore } from '../storage/workouts'
import { createName, exerciseList, topText } from './list'
import { takeUndo } from './undo'
import '../styles/exercises.css'

// Exercises (PRD-next Part 4; design/screens/exercises.png): every exercise, most recently
// used first, with its last top set. Search filters as you type; a new name can be made.

const UNDO_MS = 5000

interface Data {
  store: WorkoutStore
  tops: Map<string, TopSet>
}

export async function prepare(): Promise<Data> {
  const store = await repository().workouts()
  return { store, tops: await store.latestTop(store.exercises().map((e) => e.id)) }
}

export function Screen({ open, covered, blocked, data, nav }: ScreenProps<Data>) {
  const { store } = data
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(() => store.exercises())
  const [tops, setTops] = useState(data.tops)
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null)
  const undoText = useRef('')
  if (undo) undoText.current = `${undo.name} deleted`

  // Back from an exercise: it may have been renamed, combined or deleted, or its sets changed.
  const first = useRef(true)
  useEffect(() => {
    if (covered) return
    if (first.current) {
      first.current = false
      return
    }
    setAll(store.exercises())
    store.latestTop(store.exercises().map((e) => e.id)).then(setTops, () => {})
    const u = takeUndo()
    if (u) setUndo(u)
  }, [covered]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undo])

  const list = exerciseList(all, query)
  const create = createName(all, query)
  const make = () => {
    if (!create) return
    const ex = store.createExercise(create, Date.now())
    setAll(store.exercises())
    setQuery('')
    nav.push('exercise', ex.id)
  }

  return (
    <Frame open={open} covered={covered} blocked={blocked} label="Exercises" className="exercises">
      <ScreenHeader title="Exercises" backLabel="Back to profile" onBack={nav.back} />
      <label className="ex-search">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4.5 4.5" />
        </svg>
        <input
          type="search"
          value={query}
          placeholder="Search or type a new one"
          aria-label="Search exercises"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !list.length) make()
          }}
        />
      </label>
      <div className="ex-panel">
        {list.map((e) => (
          <button key={e.id} type="button" className="press ex-row" onClick={() => nav.push('exercise', e.id)}>
            <span className="ex-row-name">{e.name}</span>
            <span className="ex-row-top">{topText(tops.get(e.id))}</span>
          </button>
        ))}
        {create && (
          <button type="button" className="press ex-row" onClick={make}>
            <span className="ex-row-name">Create “{create}”</span>
          </button>
        )}
      </div>
      <div className="undo ex-undo" data-on={!!undo} role="status">
        <span className="undo-text">{undoText.current}</span>
        <button
          type="button"
          className="press"
          tabIndex={undo ? 0 : -1}
          onClick={() => {
            if (undo) store.restoreExercise(undo.id)
            setAll(store.exercises())
            setUndo(null)
          }}
        >
          Undo
        </button>
      </div>
    </Frame>
  )
}
