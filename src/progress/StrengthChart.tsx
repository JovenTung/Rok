import { useState, type CSSProperties, type PointerEvent } from 'react'
import { MONTHS } from '../calendar/monthMath'
import type { PlateColour } from '../storage/types'
import { changeNote, kgAxis, kgText, SPAN, type Lift, type Range } from './series'

// The heaviest set over time (PRD F8), drawn by hand: a 3 px line, a few grid lines with kg
// labels, and an 18 px marker on the current point. Dragging across it, or the arrow keys,
// moves the marker back through the sessions; letting go returns to now.
// Sizes from design/prototype-source.html lines 157–168.

const TOP = 16
const BOTTOM = 146
const LEFT = 44
const PAD = 34 // the kg labels' column
const even = (x: number) => Math.round(x / 2) * 2
const nums = (k: string) => k.split('-').map(Number)
const shortDate = (k: string) => {
  const [, m, d] = nums(k)
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`
}
const spoken = (kg: number) => String(Math.round(kg * 100) / 100)

interface Props {
  lift: Lift
  name: string
  colour: PlateColour
  range: Range
  width: number
}

export function StrengthChart({ lift, name, colour, range, width }: Props) {
  const [look, setLook] = useState(-1)
  const pts = lift.points
  const end = pts.length - 1
  const kgs = pts.map((p) => p.kg)
  const axis = kgAxis(Math.min(...kgs), Math.max(...kgs))
  const right = width - 12
  const X = (i: number) => even(LEFT + ((right - LEFT) * i) / Math.max(1, end))
  const Y = (v: number) => even(BOTTOM - ((BOTTOM - TOP) * (v - axis.from)) / (axis.to - axis.from))
  const at = look < 0 ? end : Math.min(look, end)
  const p = pts[at]

  const months: { x: number; t: string; k: string }[] = []
  let seen = -1
  let count = 0
  pts.forEach((q, i) => {
    const [y, m, d] = nums(q.date)
    const month = y * 12 + m
    if (month === seen) return
    if (seen >= 0 || d < 8) {
      if ((range < 12 || count % 2 === 0) && X(i) < width - 24) months.push({ x: X(i) - 4, t: MONTHS[m - 1].slice(0, 3), k: q.date })
      count++
    }
    seen = month
  })

  const line = pts.map((q, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(q.kg)}`).join('')
  const pick = (e: PointerEvent<HTMLInputElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * (width - PAD) + PAD
    setLook(Math.max(0, Math.min(end, Math.round(((x - LEFT) / (right - LEFT)) * end))))
  }
  const say = (q: typeof p) => `${kgText(q.kg)}${q.kg ? '' : ' weight'} on ${shortDate(q.date)}, ${q.reps} ${q.reps === 1 ? 'rep' : 'reps'}`

  return (
    <div className="lift" style={{ '--c': `var(--${colour}-line)` } as CSSProperties}>
      <h2 className="chart-name">{name}</h2>
      <p className="chart-head">
        <span className="chart-big">{kgText(p.kg)}</span>
        <span className="chart-note">{look < 0 ? changeNote(lift.change, range) : `${shortDate(p.date)}, ${p.reps} ${p.reps === 1 ? 'rep' : 'reps'}`}</span>
      </p>
      <div className="lift-chart">
        {axis.ticks.map((v) => (
          <span key={v} aria-hidden="true">
            <span className="lift-grid" style={{ top: Y(v) - 1 }} />
            <span className="lift-kg" style={{ top: Y(v) - 8 }}>
              {spoken(v)}
            </span>
          </span>
        ))}
        <svg
          className="lift-line"
          width={width}
          height="176"
          viewBox={`0 0 ${width} 176`}
          role="img"
          aria-label={`${name}, heaviest set, from ${spoken(pts[0].kg)} to ${spoken(pts[end].kg)} kilograms over ${SPAN[range]}`}
        >
          <path d={line} fill="none" stroke="var(--c)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <span className="lift-hair" style={{ transform: `translateX(${X(at)}px)`, opacity: look < 0 ? 0 : 1 }} aria-hidden="true" />
        <span className="lift-dot" style={{ transform: `translate(${X(at) - 9}px, ${Y(p.kg) - 9}px)` }} aria-hidden="true" />
        {months.map((m) => (
          <span key={m.k} className="lift-month" style={{ left: m.x }} aria-hidden="true">
            {m.t}
          </span>
        ))}
        <input
          type="range"
          className="lift-scrub"
          min={0}
          max={end}
          step={1}
          value={at}
          aria-label="Look back through sessions"
          aria-valuetext={say(p)}
          onChange={(e) => setLook(Number(e.currentTarget.value))}
          onBlur={() => setLook(-1)}
          onPointerDown={(e) => {
            // The marker follows the finger, not the hidden slider's own thumb.
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            pick(e)
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) pick(e)
          }}
          onPointerUp={() => setLook(-1)}
          onPointerCancel={() => setLook(-1)}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setLook(-1)
          }}
        />
      </div>
    </div>
  )
}
