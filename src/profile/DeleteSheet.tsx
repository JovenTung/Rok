import { useEffect, useRef, useState } from 'react'
import { Sheet, type SheetProps } from '../app/Sheet'
import { todayKey } from '../calendar/monthMath'
import { backupName, exportNow, saveFile } from '../storage/exportFile'
import { repository } from '../storage/repository'

// Delete my training (PRD-next Part 4; design/screens/delete-account.png, with the words for
// a phone without an account). Works only after typing "delete", in any case. Clears every
// day, workout, exercise and plate from the phone, then starts again at the split chooser.

export function DeleteSheet({ open, onClose }: SheetProps) {
  const [sure, setSure] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = useRef<Promise<string> | null>(null)
  const ok = sure.trim().toLowerCase() === 'delete'

  useEffect(() => {
    if (!open) {
      setSure('')
      setNote('')
      return
    }
    ready.current = exportNow()
    ready.current.catch(() => {})
  }, [open])

  const save = async () => {
    setNote('')
    try {
      await saveFile(await (ready.current ?? exportNow()), backupName(todayKey()))
    } catch (err) {
      console.warn('Rok: could not export', err)
      setNote("Couldn't make the file. Try again.")
    }
  }

  const wipe = async () => {
    if (!ok || busy) return
    setBusy(true)
    try {
      await repository().wipe()
      location.replace('/')
    } catch (err) {
      console.warn('Rok: could not delete', err)
      setBusy(false)
      setNote("Couldn't delete everything. Try again.")
    }
  }

  return (
    <Sheet open={open} title="Delete your training?" closeLabel="Cancel" onClose={onClose}>
      <p className="sheet-text">Every day, workout and exercise is removed from this phone. There’s no online copy to bring it back.</p>
      <button type="button" className="press chip delete-export" onClick={save}>
        Export file first
      </button>
      <input
        className="field delete-sure"
        value={sure}
        placeholder="Type delete to confirm"
        aria-label="Type delete to confirm"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        onChange={(e) => setSure(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void wipe()
        }}
      />
      <button type="button" className="press delete-go" disabled={!ok || busy} onClick={wipe}>
        Delete my training
      </button>
      <p className="sheet-note" role="status">
        {note}
      </p>
    </Sheet>
  )
}
