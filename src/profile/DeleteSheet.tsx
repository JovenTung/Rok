import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Sheet, type SheetProps } from '../app/Sheet'
import { todayKey } from '../calendar/monthMath'
import { backupName, exportNow, saveFile } from '../storage/exportFile'
import { repository } from '../storage/repository'
import { canSync, loadSync } from '../sync/status'

// Delete (PRD-next Part 4 "Deleting" and Part 6 "Deleting an account";
// design/screens/delete-account.png). Works only after typing "delete", in any case.
//
// Signed in, it deletes the account: every row online goes straight away, then this phone
// signs out. The training here stays unless "Also delete it from this phone" is on.
// Without an account it clears every day, workout, exercise and plate from the phone, then
// starts again at the split chooser.

export const DELETE_TEXT = {
  failed: "Couldn't delete your account. Check your connection and try again.",
  signedOut: 'Sign in again to delete your account.',
}

export function DeleteSheet({ open, onClose }: SheetProps) {
  const repo = repository()
  const [account, setAccount] = useState(false)
  const [sure, setSure] = useState('')
  const [also, setAlso] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = useRef<Promise<string> | null>(null)
  const ok = sure.trim().toLowerCase() === 'delete'

  useEffect(() => {
    if (!open) {
      setSure('')
      setNote('')
      setAlso(false)
      return
    }
    // Which one is decided as it opens, and stays while it's open.
    setAccount(canSync && !!repo.getDays().sync?.signedIn)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The file is made ahead, so it saves on the first tap, and again if a sync changes the training meanwhile.
  const days = useSyncExternalStore(repo.subscribe, repo.getDays)
  useEffect(() => {
    if (!open) return
    ready.current = exportNow()
    ready.current.catch(() => {})
  }, [open, days])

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
    try {
      await repo.wipe()
      location.replace('/')
    } catch (err) {
      console.warn('Rok: could not delete', err)
      setBusy(false)
      setNote("Couldn't delete everything. Try again.")
    }
  }

  const deleteAccount = async () => {
    try {
      const result = await (await loadSync()).controller().deleteAccount(also)
      if (result === 'done') {
        if (also) return location.replace('/')
        setBusy(false)
        return onClose()
      }
      setNote(result === 'signed-out' ? DELETE_TEXT.signedOut : DELETE_TEXT.failed)
    } catch (err) {
      console.warn('Rok: could not delete the account', err)
      setNote(DELETE_TEXT.failed)
    }
    setBusy(false)
  }

  const go = () => {
    if (!ok || busy) return
    setBusy(true)
    setNote('')
    void (account ? deleteAccount() : wipe())
  }

  return (
    <Sheet open={open} title={account ? 'Delete your account?' : 'Delete your training?'} closeLabel="Cancel" onClose={onClose}>
      <p className="sheet-text">
        {account
          ? "Your email, name and training are removed from Rok online straight away. This can't be undone."
          : 'Every day, workout and exercise is removed from this phone. There’s no online copy to bring it back.'}
      </p>
      <button type="button" className="press chip delete-export" onClick={save}>
        Export file first
      </button>
      {account && (
        <label className="delete-also">
          <span>Also delete it from this phone</span>
          <button type="button" role="switch" aria-checked={also} aria-label="Also delete it from this phone" className="press switch" onClick={() => setAlso((a) => !a)}>
            <span className="switch-knob" />
          </button>
        </label>
      )}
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
          if (e.key === 'Enter') go()
        }}
      />
      <button type="button" className="press delete-go" disabled={!ok || busy} onClick={go}>
        {account ? 'Delete account' : 'Delete my training'}
      </button>
      <p className="sheet-note" role="status">
        {note}
      </p>
    </Sheet>
  )
}
