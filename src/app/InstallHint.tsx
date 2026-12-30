import { useEffect, useRef } from 'react'

const Share = () => (
  <svg className="hint-share" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12M8 7l4-4 4 4M7 11H5.5A1.5 1.5 0 0 0 4 12.5v7A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H17" />
  </svg>
)

/** Shown once on an iPhone that hasn't installed Rok (PRD F10). */
export function InstallHint({ open, onDone }: { open: boolean; onDone: () => void }) {
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) sheet.current?.focus({ preventScroll: true })
  }, [open])

  return (
    <>
      <div className="veil" data-open={open} aria-hidden="true" onClick={onDone} />
      <div
        ref={sheet}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hint-title"
        tabIndex={-1}
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone()
        }}
      >
        <h2 id="hint-title" className="font-head text-[24px] leading-[1.3] font-bold tracking-[-0.01em]">
          Add Rok to your Home Screen
        </h2>
        <p className="mt-2 text-[17px]">
          It opens full screen and works offline. Tap <Share />
          <span className="font-semibold">Share</span>, then <span className="font-semibold">Add to Home Screen</span>.
        </p>
        <p className="mt-3 text-[16px] text-mut">Do it before you log anything: the Home Screen app keeps its own data, separate from Safari.</p>
        <button type="button" className="press clear-go" onClick={onDone}>
          OK
        </button>
      </div>
    </>
  )
}
