import { useEffect, useRef, useState } from 'react'
import type { Area, Exercise, TopSet } from '../storage/types'
import { kgText } from './prefill'
import { suggestions } from './suggest'

interface Props {
  open: boolean
  exercises: readonly Exercise[]
  plate: { id: string; areas: readonly Area[] } | null
  inWorkout: ReadonlySet<string>
  tops: ReadonlyMap<string, TopSet>
  onPick: (e: Exercise) => void
  onCreate: (name: string) => void
  onClose: () => void
}

/** "Add exercise": this plate's exercises first, then ones that fit, then search (PRD F6). */
export function ExerciseSheet({ open, exercises, plate, inWorkout, tops, onPick, onCreate, onClose }: Props) {
  const [query, setQuery] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    list.current?.scrollTo(0, 0)
    sheet.current?.focus({ preventScroll: true })
  }, [open])

  const found = open ? suggestions(exercises, plate, inWorkout, query) : []

  return (
    <>
      <div className="veil" data-open={open} aria-hidden="true" onClick={onClose} />
      <div
        ref={sheet}
        className="sheet pick-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pick-title"
        tabIndex={-1}
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="sheet-head">
          <h2 id="pick-title" className="font-head text-[24px] leading-[1.3] font-bold tracking-[-0.01em]">
            Add exercise
          </h2>
          <button type="button" className="press sheet-done" onClick={onClose}>
            Cancel
          </button>
        </div>
        <label className="pick-search">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4.5 4.5" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search or type a new exercise"
            placeholder="Search or type a new one"
            autoComplete="off"
            enterKeyHint="go"
            onKeyDown={(e) => {
              const first = found[0]
              if (e.key !== 'Enter' || !first) return
              if (first.kind === 'create') onCreate(first.name)
              else onPick(first.exercise)
            }}
          />
        </label>
        <div ref={list} className="pick-list">
          {found.map((s) => {
            if (s.kind === 'create') {
              return (
                <button key="+" type="button" className="press pick-row" onClick={() => onCreate(s.name)}>
                  <span className="pick-name">Create “{s.name}”</span>
                </button>
              )
            }
            const top = tops.get(s.exercise.id)
            return (
              <button key={s.exercise.id} type="button" className="press pick-row" onClick={() => onPick(s.exercise)}>
                <span className="pick-name">{s.exercise.name}</span>
                {top && <span className="pick-last">{`${kgText(top.kg)} × ${top.reps}`}</span>}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}
