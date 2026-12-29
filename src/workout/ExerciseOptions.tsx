import { useEffect, useRef } from 'react'
import { MAX_EXERCISE_NAME } from './suggest'

interface Props {
  open: boolean
  name: string
  canUp: boolean
  canDown: boolean
  onRename: (name: string) => void
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
  onClose: () => void
}

/**
 * Tapping an exercise's name: rename it (everywhere), move it, or remove it from this
 * workout. Holding the name drags it instead (drag.ts); Move up and down are the
 * keyboard and screen-reader way to do the same.
 */
export function ExerciseOptions({ open, name, canUp, canDown, onRename, onMove, onRemove, onClose }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) sheet.current?.focus({ preventScroll: true })
  }, [open])

  // Move up at the top turns itself off; focus stays in the sheet so Escape still works.
  useEffect(() => {
    const el = sheet.current
    const at = document.activeElement
    if (open && el && (!el.contains(at) || (at as HTMLButtonElement).disabled)) el.focus({ preventScroll: true })
  }, [open, canUp, canDown])

  // Shows the stored name again whenever it changes or a rename was refused.
  useEffect(() => {
    if (field.current && document.activeElement !== field.current) field.current.value = name
  }, [name, open])

  return (
    <>
      <div className="veil" data-open={open} aria-hidden="true" onClick={onClose} />
      <div
        ref={sheet}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        tabIndex={-1}
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="sheet-head">
          <h2 id="options-title" className="options-title font-head text-[24px] leading-[1.3] font-bold tracking-[-0.01em]">
            {name}
          </h2>
          <button type="button" className="press sheet-done" onClick={onClose}>
            Done
          </button>
        </div>
        <input
          ref={field}
          className="sheet-name options-name"
          defaultValue={name}
          maxLength={MAX_EXERCISE_NAME}
          aria-label="Exercise name"
          autoComplete="off"
          enterKeyHint="done"
          onBlur={(e) => {
            onRename(e.currentTarget.value)
            e.currentTarget.value = name
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <p className="options-note">Renames it in every workout.</p>
        <div className="options-actions">
          <button type="button" className="press options-action" disabled={!canUp} onClick={() => onMove(-1)}>
            Move up
          </button>
          <button type="button" className="press options-action" disabled={!canDown} onClick={() => onMove(1)}>
            Move down
          </button>
          <button type="button" className="press options-action" onClick={onRemove}>
            Remove from workout
          </button>
        </div>
      </div>
    </>
  )
}
