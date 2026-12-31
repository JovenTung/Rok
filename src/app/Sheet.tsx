import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'

// A sheet from the bottom, as in design/screens/backup-signed-out.png: veil, title and a
// Done (or Cancel) button. It slides with CSS (plates.css); Escape or the veil closes it.

interface Props {
  open: boolean
  title: string
  closeLabel?: string
  onClose: () => void
  /** Above the split chooser (first open), but under the front page. */
  top?: boolean
  children: ReactNode
}

export function Sheet({ open, title, closeLabel = 'Done', onClose, top, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.focus({ preventScroll: true })
  }, [open])
  return (
    <>
      <div className="veil" data-open={open} data-top={top || undefined} aria-hidden="true" onClick={onClose} />
      <div
        ref={ref}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-open={open}
        data-top={top || undefined}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="press sheet-done" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
        {children}
      </div>
    </>
  )
}

export interface SheetProps {
  open: boolean
  onClose: () => void
}

/**
 * A sheet whose code loads only when it's first opened. It mounts closed, then opens a
 * frame later so it slides up, and stays mounted so it can slide away.
 */
export function useLazySheet(load: () => Promise<ComponentType<SheetProps>>) {
  const [Comp, setComp] = useState<ComponentType<SheetProps> | null>(null)
  const [open, setOpen] = useState(false)
  const show = () =>
    load().then(
      (C) => {
        setComp(() => C)
        requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)))
      },
      (err) => console.warn('Rok: could not open that', err),
    )
  const close = () => setOpen(false)
  const node = Comp ? <Comp open={open} onClose={close} /> : null
  return { open, show, close, node }
}
