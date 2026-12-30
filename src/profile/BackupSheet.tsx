import { useEffect, useRef, useState } from 'react'
import { Sheet } from '../app/Sheet'
import { todayKey } from '../calendar/monthMath'
import { backupName, exportNow, saveFile } from '../storage/exportFile'
import { repository } from '../storage/repository'

// Backup (PRD F11), from the profile. Until online backup is built (PRD-next Part 6) it has
// only Export file and Import file: Export writes everything to one JSON file; Import reads
// one back and, after asking, replaces everything on the phone.

type BackupModule = typeof import('../storage/backup')
type Restore = NonNullable<ReturnType<BackupModule['parseBackup']>>

export function BackupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const repo = repository()
  const file = useRef<HTMLInputElement>(null)
  const ready = useRef<Promise<string> | null>(null)
  const [ask, setAsk] = useState<{ restore: Restore; summary: string } | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) {
      setAsk(null)
      setNote('')
      ready.current = null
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

  const read = async (picked: File | undefined) => {
    if (!picked) return
    setNote('')
    const m = await import('../storage/backup')
    const restore = m.parseBackup(await picked.text())
    if (!restore) return setNote("That file isn't a Rok backup.")
    setAsk({ restore, summary: m.backupSummary(restore) })
  }

  const replace = async () => {
    if (!ask) return
    try {
      const m = await import('../storage/backup')
      await m.restoreBackup(repo, ask.restore)
      // Start again from what was just saved, so every screen and cache reads the backup.
      location.replace('/')
    } catch (err) {
      console.warn('Rok: could not restore', err)
      setAsk(null)
      setNote("Couldn't restore that backup. Nothing was changed.")
    }
  }

  return (
    <Sheet open={open} title="Backup" onClose={onClose}>
      <p className="sheet-text">Keep your own copy of everything in one file.</p>
      {ask ? (
        <div role="group" aria-labelledby="restore-q">
          <p id="restore-q" className="sheet-text sheet-ask">
            Replace everything on this phone with this backup? It has {ask.summary}.
          </p>
          <div className="chips">
            <button type="button" className="press chip chip-ink" onClick={replace}>
              Replace
            </button>
            <button type="button" className="press chip" onClick={() => setAsk(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="chips">
          <button type="button" className="press chip" onClick={save}>
            Export file
          </button>
          <button type="button" className="press chip" onClick={() => file.current?.click()}>
            Import file
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void read(e.currentTarget.files?.[0])
              e.currentTarget.value = ''
            }}
          />
        </div>
      )}
      <p className="sheet-note" role="status">
        {note}
      </p>
    </Sheet>
  )
}
