import { useEffect, useRef, useState } from 'react'
import { isIOS, thisDevice } from '../app/install'
import { todayKey } from '../calendar/monthMath'
import { repository } from '../storage/repository'

// Backup (PRD F11), at the bottom of the plates sheet: Export writes everything to one
// JSON file; Import reads one back and, after asking, replaces everything on the phone.
// The backup code loads only when the sheet opens.

type BackupModule = typeof import('../storage/backup')
type Restore = NonNullable<ReturnType<BackupModule['parseBackup']>>

export function BackupRow({ open }: { open: boolean }) {
  const repo = repository()
  const file = useRef<HTMLInputElement>(null)
  const mod = useRef<BackupModule | null>(null)
  const parts = useRef<Awaited<ReturnType<BackupModule['loadBackupParts']>> | null>(null)
  const [ask, setAsk] = useState<{ restore: Restore; summary: string } | null>(null)
  const [note, setNote] = useState('')
  const iphone = isIOS(thisDevice())

  // Load the backup code as the sheet opens. On an iPhone, read the sets ahead too: the
  // Share sheet only opens straight from a tap, not after waiting on the database.
  useEffect(() => {
    if (!open) {
      setAsk(null)
      setNote('')
      return
    }
    let live = true
    import('../storage/backup').then(async (m) => {
      mod.current = m
      if (iphone) {
        const p = await m.loadBackupParts(repo)
        if (live) parts.current = p
      }
    }, () => {})
    return () => {
      live = false
      parts.current = null
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setNote('')
    try {
      const m = mod.current ?? (await import('../storage/backup'))
      const name = m.backupName(todayKey())
      const ready = parts.current
      const text = ready ? m.backupText(repo.getDays(), ready, Date.now()) : await m.exportBackup(repo, Date.now())
      const backup = new File([text], name, { type: 'application/json' })
      if (iphone && navigator.canShare?.({ files: [backup] })) {
        try {
          await navigator.share({ files: [backup] })
          return
        } catch (err) {
          if ((err as Error).name === 'AbortError') return
        }
      }
      const url = URL.createObjectURL(backup)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (err) {
      console.warn('Rok: could not export', err)
      setNote("Couldn't make the backup. Try again.")
    }
  }

  const read = async (picked: File | undefined) => {
    if (!picked) return
    setNote('')
    const m = mod.current ?? (await import('../storage/backup'))
    const restore = m.parseBackup(await picked.text())
    if (!restore) return setNote("That file isn't a Rok backup.")
    setAsk({ restore, summary: m.backupSummary(restore) })
  }

  const replace = async () => {
    if (!ask) return
    try {
      const m = mod.current ?? (await import('../storage/backup'))
      await m.restoreBackup(repo, ask.restore)
      // Start again from what was just saved, so every screen and cache reads the backup.
      location.reload()
    } catch (err) {
      console.warn('Rok: could not restore', err)
      setAsk(null)
      setNote("Couldn't restore that backup. Nothing was changed.")
    }
  }

  return (
    <div className="backup">
      <h3 className="sheet-sub">Backup</h3>
      {ask ? (
        <div role="group" aria-labelledby="restore-q">
          <p id="restore-q" className="backup-ask">
            Replace everything on this phone with this backup? It has {ask.summary}.
          </p>
          <div className="sheet-splits">
            <button type="button" className="press chip chip-ink" onClick={replace}>
              Replace
            </button>
            <button type="button" className="press chip" onClick={() => setAsk(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="sheet-splits">
          <button type="button" className="press chip" onClick={save}>
            Export
          </button>
          <button type="button" className="press chip" onClick={() => file.current?.click()}>
            Import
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
      <p className="backup-note" role="status">
        {note}
      </p>
    </div>
  )
}
