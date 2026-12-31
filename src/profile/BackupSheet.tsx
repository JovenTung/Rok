import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Sheet, type SheetProps } from '../app/Sheet'
import { todayKey } from '../calendar/monthMath'
import { backupName, exportNow, saveFile } from '../storage/exportFile'
import { repository } from '../storage/repository'
import { backedUpText, backupOf, canSync, hasSession, liveSync, loadSync, waitingText } from '../sync/status'
import '../styles/backup.css'

// Backup (PRD F11; PRD-next Part 6 S1–S4; design/screens/backup-signed-out.png,
// backup-code.png and backup-signed-in.png). Signing in emails a 6-digit code, never a link:
// a link opens in Safari, which doesn't share storage with the installed app. The sync code
// loads when this opens. Export file and Import file stay, signed in or not. Built without
// the Supabase address and key, it has only those two.

type BackupModule = typeof import('../storage/backup')
type Restore = NonNullable<ReturnType<BackupModule['parseBackup']>>

export const CODE_LENGTH = 6
export const RESEND_AFTER = 60_000

export const SIGN_IN_TEXT = {
  wrong: "That code didn't work. Check it or send a new one.",
  sendFailed: "Couldn't send the code. Check your connection and try again.",
  tooMany: 'Too many codes asked for. Wait a few minutes, then try again.',
  refused: "Couldn't send a code to that address. Check it and try again.",
  signInFailed: "Couldn't sign in. Check your connection and try again.",
  email: 'Enter your email address.',
}

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

type Step = 'email' | 'code' | 'other'

export interface BackupSheetProps {
  open: boolean
  onClose: () => void
  /** "What Rok stores" opens the privacy screen. Without it, the link goes to /privacy. */
  onPrivacy?: () => void
  /** Over the split chooser on first open. */
  top?: boolean
}

export function BackupSheet({ open, onClose, onPrivacy, top }: BackupSheetProps) {
  const repo = repository()
  const days = useSyncExternalStore(repo.subscribe, repo.getDays)
  const live = useSyncExternalStore(liveSync.subscribe, liveSync.get)
  const sync = days.sync
  const state = backupOf(sync, hasSession(), live.ended)
  const linked = state === 'on' || state === 'ended'

  const file = useRef<HTMLInputElement>(null)
  const ready = useRef<Promise<string> | null>(null)
  const [ask, setAsk] = useState<{ restore: Restore; summary: string } | null>(null)
  const [fileNote, setFileNote] = useState('')

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState(() => sync?.email ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [signNote, setSignNote] = useState('')
  const [resendReady, setResendReady] = useState(true)
  const resendTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const codeField = useRef<HTMLInputElement>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!open) {
      setAsk(null)
      setFileNote('')
      setSignNote('')
      ready.current = null
      return
    }
    setNow(Date.now())
    if (!canSync) return
    // The sync code, ready for the first tap; signed in, it backs up now, so the time is fresh.
    loadSync().then(
      (m) => m.controller().start(),
      () => {},
    )
  }, [open])

  // The file is made ahead, so it saves on the first tap, and made again whenever the
  // training changes while the sheet is open: signing in, Replace, or a sync.
  useEffect(() => {
    if (!open) return
    ready.current = exportNow()
    ready.current.catch(() => {})
  }, [open, days])

  // "Backed up 2 minutes ago" keeps up while the sheet is open.
  useEffect(() => {
    if (!open || state !== 'on') return
    const tick = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(tick)
  }, [open, state])

  useEffect(() => () => clearTimeout(resendTimer.current ?? undefined), [])

  // The account step is over once this phone is linked (here, or by the other sheet).
  useEffect(() => {
    if (state === 'on') {
      setStep('email')
      setCode('')
    }
  }, [state])

  useEffect(() => {
    if (step === 'code') codeField.current?.focus({ preventScroll: true })
  }, [step])

  const close = () => {
    if (step === 'other') void keepMine()
    onClose()
  }

  const save = async () => {
    setFileNote('')
    try {
      await saveFile(await (ready.current ?? exportNow()), backupName(todayKey()))
    } catch (err) {
      console.warn('Rok: could not export', err)
      setFileNote("Couldn't make the file. Try again.")
    }
  }

  const read = async (picked: File | undefined) => {
    if (!picked) return
    setFileNote('')
    const m = await import('../storage/backup')
    const restore = m.parseBackup(await picked.text())
    if (!restore) return setFileNote("That file isn't a Rok backup.")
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
      setFileNote("Couldn't restore that backup. Nothing was changed.")
    }
  }

  const waitToResend = () => {
    setResendReady(false)
    clearTimeout(resendTimer.current ?? undefined)
    resendTimer.current = setTimeout(() => setResendReady(true), RESEND_AFTER)
  }

  const send = async () => {
    const to = email.trim()
    if (busy) return
    if (!looksLikeEmail(to)) return setSignNote(SIGN_IN_TEXT.email)
    setBusy(true)
    setSignNote('')
    try {
      const sent = await (await loadSync()).controller().sendCode(to)
      if (sent === 'sent') {
        setCode('')
        setStep('code')
        waitToResend()
      } else setSignNote(sent === 'too-many' ? SIGN_IN_TEXT.tooMany : sent === 'refused' ? SIGN_IN_TEXT.refused : SIGN_IN_TEXT.sendFailed)
    } catch {
      setSignNote(SIGN_IN_TEXT.sendFailed)
    } finally {
      setBusy(false)
    }
  }

  const verify = async (value: string) => {
    if (busy) return
    if (value.length !== CODE_LENGTH) return codeField.current?.focus()
    setBusy(true)
    setSignNote('')
    try {
      const result = await (await loadSync()).controller().verifyCode(email.trim(), value)
      if (result === 'other-account') setStep('other')
      else if (result !== 'done') setSignNote(result === 'wrong' ? SIGN_IN_TEXT.wrong : SIGN_IN_TEXT.signInFailed)
    } catch {
      setSignNote(SIGN_IN_TEXT.signInFailed)
    } finally {
      setBusy(false)
    }
  }

  const replaceWithAccount = async () => {
    if (busy) return
    setBusy(true)
    setSignNote('')
    try {
      const result = await (await loadSync()).controller().replaceWithAccount()
      if (result !== 'done') {
        setStep('email')
        setSignNote(SIGN_IN_TEXT.signInFailed)
      }
    } catch {
      setStep('email')
      setSignNote(SIGN_IN_TEXT.signInFailed)
    } finally {
      setBusy(false)
    }
  }

  async function keepMine() {
    setStep('email')
    setCode('')
    try {
      await (await loadSync()).controller().keepMine()
    } catch {
      // Signed out the next time the app starts.
    }
  }

  const privacy = onPrivacy ? (
    <button type="button" className="press backup-link" onClick={onPrivacy}>
      What Rok stores
    </button>
  ) : (
    <a className="press backup-link" href="/privacy">
      What Rok stores
    </a>
  )

  const signIn =
    step === 'other' ? (
      <div role="group" aria-labelledby="other-q">
        <p id="other-q" className="sheet-text sheet-ask">
          This phone's training belongs to another account.
        </p>
        <button type="button" className="press chip backup-export" onClick={save}>
          Export file
        </button>
        <button type="button" className="press backup-go backup-go-wrap" disabled={busy} aria-busy={busy} onClick={replaceWithAccount}>
          {busy ? <span className="spinner" aria-label="Replacing" /> : "Replace it with this account's training"}
        </button>
        <div className="backup-links">
          <button type="button" className="press backup-link" onClick={() => void keepMine()}>
            Cancel
          </button>
        </div>
      </div>
    ) : step === 'code' ? (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void verify(code)
        }}
      >
        <p className="sheet-text">Enter the 6-digit code sent to {email.trim()}.</p>
        <input
          ref={codeField}
          className="field backup-field backup-code"
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={CODE_LENGTH}
          aria-label="6-digit code"
          enterKeyHint="go"
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)
            setCode(digits)
            if (digits.length === CODE_LENGTH) void verify(digits)
          }}
        />
        <button type="submit" className="press backup-go" disabled={busy} aria-busy={busy}>
          {busy ? <span className="spinner" aria-label="Signing in" /> : 'Sign in'}
        </button>
        <p className="backup-note" role="status">
          {signNote}
        </p>
        <div className="backup-links">
          <button
            type="button"
            className="press backup-link"
            onClick={() => {
              setSignNote('')
              setStep('email')
            }}
          >
            Change email
          </button>
          <button type="button" className="press backup-link" disabled={!resendReady || busy} onClick={send}>
            Send a new code
          </button>
        </div>
      </form>
    ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <p className="sheet-text">{state === 'ended' ? 'Sign in again to keep backing up' : "Keep a copy online, so losing your phone doesn't lose your training."}</p>
        <input
          className="field backup-field"
          type="email"
          value={email}
          placeholder="Email address"
          aria-label="Email address"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          enterKeyHint="send"
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" className="press backup-go" disabled={busy} aria-busy={busy}>
          {busy ? <span className="spinner" aria-label="Sending" /> : 'Email me a code'}
        </button>
        <p className="backup-note" role="status">
          {signNote}
        </p>
        <div className="backup-links">{privacy}</div>
      </form>
    )

  const waiting = live.failed && live.waiting > 0
  const status = state === 'on' && (
    <div className="backup-status">
      <span className="backup-tick" data-waiting={waiting} aria-hidden="true">
        {!waiting && (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className="backup-who">
        <span className="backup-when">{waiting ? waitingText(live.waiting) : backedUpText(sync?.backedUpAt, now)}</span>
        <span className="backup-email">{sync?.email}</span>
      </span>
    </div>
  )

  const files = ask ? (
    <div role="group" aria-labelledby="restore-q">
      <p id="restore-q" className="sheet-text sheet-ask">
        {linked ? `Replace everything on this phone and in your online backup with this backup? It has ${ask.summary}.` : `Replace everything on this phone with this backup? It has ${ask.summary}.`}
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
  )

  return (
    <Sheet open={open} title="Backup" onClose={close} top={top}>
      {state === 'unavailable' ? (
        <p className="sheet-text">Keep your own copy of everything in one file.</p>
      ) : state === 'on' ? (
        status
      ) : (
        signIn
      )}
      {state !== 'unavailable' && step !== 'other' && <p className="sheet-sub backup-own">Or keep your own copy</p>}
      {step !== 'other' && files}
      <p className="sheet-note" role="status">
        {fileNote}
      </p>
    </Sheet>
  )
}

/** On first open, over the split chooser ("I already use Rok"). */
export const TopBackupSheet = (props: SheetProps) => <BackupSheet {...props} top />
