import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { formatKg, type Aim } from './prefill'

// The dock: weight and reps steppers and one Log set button (PRD F5).

const MAX_KG = 999.75
const MAX_REPS = 999
const clampKg = (kg: number) => Math.min(MAX_KG, Math.max(0, Math.round(kg * 100) / 100))
const clampReps = (r: number) => Math.min(MAX_REPS, Math.max(1, Math.round(r)))

/** One step on press, then repeats while held: after 400 ms every 100 ms, then every 50 ms. */
function useHold(step: () => void) {
  const latest = useRef(step)
  latest.current = step
  const timer = useRef(0)
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  return {
    onPointerDown(e: React.PointerEvent) {
      if (e.button !== 0) return
      stop()
      // A number being typed is set first, so the step starts from it.
      const typing = document.activeElement
      if (typing instanceof HTMLInputElement && typing.classList.contains('dock-input')) flushSync(() => typing.blur())
      latest.current()
      let n = 0
      const tick = () => {
        latest.current()
        timer.current = window.setTimeout(tick, ++n > 10 ? 50 : 100)
      }
      timer.current = window.setTimeout(tick, 400)
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // Pointer presses already stepped; a keyboard press (detail 0) steps here.
    onClick(e: React.MouseEvent) {
      if (e.detail === 0) latest.current()
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }
}

const Minus = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
  </svg>
)
const Plus = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

function StepButton({ label, onStep, disabled, children }: { label: string; onStep: () => void; disabled: boolean; children: ReactNode }) {
  const hold = useHold(onStep)
  return (
    <button type="button" className="press dock-step" aria-label={label} disabled={disabled} {...hold}>
      {children}
    </button>
  )
}

interface FieldProps {
  value: number
  text: string
  unit: string
  label: string
  decimal: boolean
  disabled: boolean
  parse: (s: string) => number | null
  onCommit: (n: number) => void
}

/** The number in a stepper. Tapping it opens the phone's number pad. */
function NumberField({ value, text, unit, label, decimal, disabled, parse, onCommit }: FieldProps) {
  const [editing, setEditing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const done = (el: HTMLInputElement) => {
    const n = parse(el.value)
    setEditing(false)
    if (n !== null && n !== value) onCommit(n)
  }
  return editing ? (
    <span className="dock-value">
      <input
        ref={input}
        className="dock-input"
        inputMode={decimal ? 'decimal' : 'numeric'}
        enterKeyHint="done"
        autoComplete="off"
        aria-label={label}
        defaultValue={String(value)}
        onBlur={(e) => done(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setEditing(false)
        }}
      />
      <span className="dock-unit">{unit}</span>
    </span>
  ) : (
    <button
      type="button"
      className="dock-value"
      aria-label={`${label}, ${text}`}
      disabled={disabled}
      onClick={() => {
        // Open the field and focus it inside the tap, so the phone shows its keyboard.
        flushSync(() => setEditing(true))
        input.current?.focus()
        input.current?.select()
      }}
    >
      <span className="dock-number">{text}</span>
      <span className="dock-unit" style={{ visibility: unit ? 'visible' : 'hidden' }}>
        {unit || 'kg'}
      </span>
    </button>
  )
}

const parseKg = (s: string) => {
  const n = Number(s.trim().replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= MAX_KG ? clampKg(n) : null
}
const parseReps = (s: string) => {
  const n = Number(s.trim())
  return Number.isInteger(n) && n >= 1 && n <= MAX_REPS ? n : null
}

interface Props {
  title: string
  aim: Aim
  step: number
  /** A finished set is loaded: the button saves it, and Delete shows. */
  editing: boolean
  disabled: boolean
  onAim: (aim: Aim) => void
  onLog: () => void
  onDelete: () => void
  undo: { text: string; onUndo: () => void } | null
}

export function SetDock({ title, aim, step, editing, disabled, onAim, onLog, onDelete, undo }: Props) {
  // Repeats read the newest numbers, not the ones from when the hold began.
  const now = useRef(aim)
  now.current = aim
  const setKg = (kg: number) => onAim({ ...now.current, kg: clampKg(kg) })
  const setReps = (reps: number) => onAim({ ...now.current, reps: clampReps(reps) })
  const stepText = formatKg(step)
  const undoText = useRef('')
  if (undo) undoText.current = undo.text

  return (
    <section className="dock" aria-label="Log a set">
      <div className="dock-head">
        <h2 className="dock-title font-head">{title}</h2>
        <button type="button" className="dock-delete" style={{ visibility: editing ? 'visible' : 'hidden' }} onClick={onDelete}>
          Delete
        </button>
      </div>
      <div className="dock-steppers">
        <div className="dock-stepper">
          <StepButton label={`${stepText} kilograms less`} disabled={disabled} onStep={() => setKg(now.current.kg - step)}>
            <Minus />
          </StepButton>
          <NumberField
            value={aim.kg}
            text={formatKg(aim.kg)}
            unit={aim.kg === 0 ? '' : 'kg'}
            label="Weight in kilograms"
            decimal
            disabled={disabled}
            parse={parseKg}
            onCommit={setKg}
          />
          <StepButton label={`${stepText} kilograms more`} disabled={disabled} onStep={() => setKg(now.current.kg + step)}>
            <Plus />
          </StepButton>
        </div>
        <div className="dock-stepper">
          <StepButton label="One rep less" disabled={disabled} onStep={() => setReps(now.current.reps - 1)}>
            <Minus />
          </StepButton>
          <NumberField value={aim.reps} text={String(aim.reps)} unit="reps" label="Reps" decimal={false} disabled={disabled} parse={parseReps} onCommit={setReps} />
          <StepButton label="One rep more" disabled={disabled} onStep={() => setReps(now.current.reps + 1)}>
            <Plus />
          </StepButton>
        </div>
      </div>
      <button type="button" className="press dock-log" disabled={disabled} onClick={onLog}>
        {editing ? 'Save set' : 'Log set'}
      </button>
      <div className="undo dock-undo" data-on={!!undo} role="status">
        <span className="undo-text">{undoText.current}</span>
        <button type="button" className="press" tabIndex={undo ? 0 : -1} onClick={() => undo?.onUndo()}>
          Undo
        </button>
      </div>
    </section>
  )
}
