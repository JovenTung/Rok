import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { COLOUR_ORDER, MAX_NAME, MAX_PLATES, SPLITS, activePlates, currentSplit } from '../storage/plates'
import { repository } from '../storage/repository'
import type { DayStore, PlateColour, SessionType } from '../storage/types'
import { FlatPlate } from '../tray/Plate'
import { BackupRow } from './BackupRow'

const COLOUR_NAME: Record<PlateColour, string> = { blue: 'Blue', red: 'Red', yellow: 'Yellow', purple: 'Purple', pink: 'Pink' }
const UNDO_MS = 5000

interface Props {
  open: boolean
  store: DayStore
  onClose: () => void
}

/**
 * "Your plates": rename, recolour, add and remove plates, or start again from a split.
 * Every change shows straight away; there is no save button. Removing a plate or
 * changing split offers Undo for 5 seconds.
 */
export function PlatesSheet({ open, store, onClose }: Props) {
  const repo = repository()
  const plates = activePlates(store)
  const split = currentSplit(store)
  const sheet = useRef<HTMLDivElement>(null)
  const nameAtFocus = useRef('')
  const [paint, setPaint] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ text: string; types: SessionType[] } | null>(null)
  const undoText = useRef('')
  if (undo) undoText.current = undo.text

  useEffect(() => {
    if (open) sheet.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undo])

  const close = () => {
    setUndo(null)
    setPaint(null)
    onClose()
  }

  /** Runs a change that can be undone, keeping the plates as they were before it. */
  const undoable = (text: string, change: () => void) => {
    const before = repo.getDays().types
    change()
    if (repo.getDays().types !== before) setUndo({ text, types: before })
  }

  const add = () => {
    // Commit the new row inside the tap, then focus it, so the phone opens the keyboard.
    let id = ''
    flushSync(() => {
      id = repo.addPlate()
      setPaint(null)
    })
    const input = sheet.current?.querySelector<HTMLInputElement>(`[data-name="${id}"]`)
    input?.focus()
    input?.select()
  }

  return (
    <>
      <div className="veil" data-open={open} aria-hidden="true" onClick={close} />
      <div
        ref={sheet}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plates-title"
        tabIndex={-1}
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
        }}
      >
        <div className="sheet-head">
          <h2 id="plates-title" className="font-head text-[24px] leading-[1.3] font-bold tracking-[-0.01em]">
            Your plates
          </h2>
          <button type="button" className="press sheet-done" onClick={close}>
            Done
          </button>
        </div>
        <div className="mt-[6px]">
          {plates.map((t) => (
            <div key={t.id}>
              <div className="sheet-row">
                <button
                  type="button"
                  className="press sheet-plate"
                  aria-label={`Change colour of ${t.name}`}
                  aria-expanded={paint === t.id}
                  onClick={() => setPaint((p) => (p === t.id ? null : t.id))}
                >
                  <FlatPlate colour={t.colour} size={46} />
                </button>
                <input
                  className="sheet-name"
                  data-name={t.id}
                  value={t.name}
                  maxLength={MAX_NAME}
                  aria-label="Plate name"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  onFocus={() => (nameAtFocus.current = t.name)}
                  onChange={(e) => repo.renamePlate(t.id, e.target.value)}
                  onBlur={() => repo.settleName(t.id, nameAtFocus.current)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
                <button
                  type="button"
                  className="press sheet-remove"
                  aria-label={`Remove ${t.name}`}
                  disabled={plates.length < 2}
                  onClick={() => {
                    setPaint(null)
                    undoable(`${t.name} removed`, () => repo.removePlate(t.id))
                  }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {paint === t.id && (
                <div className="sheet-swatches">
                  {COLOUR_ORDER.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="press swatch"
                      aria-label={COLOUR_NAME[c]}
                      aria-pressed={t.colour === c}
                      onClick={() => repo.recolourPlate(t.id, c)}
                    >
                      <span className="swatch-disc" data-colour={c}>
                        <span className="disc-hub inset-[5px]" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {plates.length < MAX_PLATES && (
            <button type="button" className="press sheet-add" onClick={add}>
              <span className="sheet-add-ring">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              Add a plate
            </button>
          )}
        </div>
        <h3 className="sheet-sub">Or start from a split</h3>
        <div className="sheet-splits sheet-splits-undo">
          {SPLITS.map((s, i) => (
            <button
              key={s.name}
              type="button"
              className="press chip"
              aria-pressed={i === split}
              onClick={() => {
                if (i === split) return
                setPaint(null)
                undoable('Split changed', () => repo.chooseSplit(i))
              }}
            >
              {s.name}
            </button>
          ))}
          <div className="undo" data-on={!!undo} role="status">
            <span className="undo-text">{undoText.current}</span>
            <button
              type="button"
              className="press"
              tabIndex={undo ? 0 : -1}
              onClick={() => {
                if (undo) repo.restorePlates(undo.types)
                setUndo(null)
              }}
            >
              Undo
            </button>
          </div>
        </div>
        <BackupRow open={open} />
      </div>
    </>
  )
}
