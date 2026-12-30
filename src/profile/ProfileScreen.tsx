import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CONTACT_EMAIL } from '../app/contact'
import { Frame, ScreenHeader } from '../app/Screen'
import { useLazySheet } from '../app/Sheet'
import { applyTheme, resolveTheme, systemIsDark } from '../app/theme'
import type { ScreenProps } from '../app/useScreens'
import { Barbell } from '../barbell/Barbell'
import { todayKey } from '../calendar/monthMath'
import { MAX_PERSON_NAME } from '../storage/migrate'
import { activePlates } from '../storage/plates'
import { repository } from '../storage/repository'
import type { ThemeSetting } from '../storage/types'
import type { WorkoutStore } from '../storage/workouts'
import { BackupSheet } from './BackupSheet'
import { eachLine, lifetime, totalsLine } from './lifetime'
import '../styles/profile.css'

// Profile (PRD-next Part 4; design/screens/profile-no-account.png). Opens from the person
// icon on the calendar. Sign out and Delete account come with online backup (Part 6);
// until then there's no account, so "Delete my training" shows instead.

interface Data {
  store: WorkoutStore | null
}

/** The workout store is usually open already; the exercise count needs it. */
export async function prepare(): Promise<Data> {
  return { store: await repository().workouts().catch(() => null) }
}

const THEMES: { key: ThemeSetting; name: string }[] = [
  { key: 'system', name: 'Auto' },
  { key: 'light', name: 'Light' },
  { key: 'dark', name: 'Dark' },
]

const Chevron = () => (
  <span className="row-chevron">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  </span>
)

function Row({ name, onClick, href, children }: { name: string; onClick?: () => void; href?: string; children?: ReactNode }) {
  const inside = (
    <>
      <span className="profile-row-name">{name}</span>
      <span className="profile-row-end">
        {children}
        <Chevron />
      </span>
    </>
  )
  if (href)
    return (
      <a className="press profile-row" href={href}>
        {inside}
      </a>
    )
  return (
    <button type="button" className="press profile-row" onClick={onClick}>
      {inside}
    </button>
  )
}

const FEEDBACK = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Rok feedback, version ${__APP_VERSION__}`)}`

export function Screen({ open, covered, blocked, data, nav }: ScreenProps<Data>) {
  const repo = repository()
  const days = useSyncExternalStore(repo.subscribe, repo.getDays)
  const life = useMemo(() => lifetime(days), [days])
  const name = days.settings.name ?? ''
  const plates = activePlates(days)

  // Exercises can be added, deleted or combined on the screens this one opens.
  const count = () => data.store?.exercises().filter((e) => !e.deleted).length ?? null
  const [exercises, setExercises] = useState(count)
  useEffect(() => {
    if (!covered) setExercises(count())
  }, [covered]) // eslint-disable-line react-hooks/exhaustive-deps

  const backup = useState(false)
  const importing = useLazySheet(() => import('../import/ImportSheet').then((m) => m.ImportSheet))
  const deleting = useLazySheet(() => import('./DeleteSheet').then((m) => m.DeleteSheet))
  const sheetOpen = backup[0] || importing.open || deleting.open

  const setTheme = (t: ThemeSetting) => {
    repo.setThemeSetting(t)
    applyTheme(resolveTheme(t, systemIsDark()), true)
  }

  return (
    <>
      <Frame open={open} covered={covered} blocked={blocked || sheetOpen} label="Profile" className="profile">
        <ScreenHeader title="Profile" backLabel="Back to calendar" onBack={nav.back} />
        <div className="profile-me">
          <span className="profile-plate" data-colour={life.favourite} aria-hidden="true">
            <span className="profile-plate-hub" />
            <span className="profile-plate-tab top-[3px]" />
            <span className="profile-plate-tab bottom-[3px]" />
            <span className="profile-plate-letter">{name.trim().charAt(0).toUpperCase()}</span>
          </span>
          <span className="profile-who">
            <input
              className="profile-name"
              value={name}
              maxLength={MAX_PERSON_NAME}
              placeholder="Add your name"
              aria-label="Your name"
              autoComplete="name"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="done"
              onChange={(e) => repo.setName(e.target.value)}
              onBlur={(e) => repo.setName(e.target.value.trim())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
            <span className="profile-where">Saved on this phone only</span>
          </span>
        </div>
        <div className="profile-bar">
          <Barbell plates={life.plates} month="lifetime" />
        </div>
        <p className="profile-totals">{totalsLine(life, todayKey())}</p>
        <p className="profile-each">{eachLine(life.each)}</p>
        <div className="profile-rows">
          <Row name="Plates" onClick={nav.openPlates}>
            <span className="profile-minis">
              {plates.map((p) => (
                <span key={p.id} className="profile-mini" data-colour={p.colour} />
              ))}
            </span>
          </Row>
          <Row name="Exercises" onClick={() => nav.push('exercises')}>
            {exercises}
          </Row>
          <Row name="Backup" onClick={() => backup[1](true)} />
          <Row name="Import from Strong" onClick={importing.show} />
          <div className="profile-row">
            <span id="appearance" className="profile-row-name">
              Appearance
            </span>
            <span role="group" aria-labelledby="appearance" className="segments">
              {THEMES.map((t) => (
                <button key={t.key} type="button" className="segment" aria-pressed={days.settings.theme === t.key} onClick={() => setTheme(t.key)}>
                  {t.name}
                </button>
              ))}
            </span>
          </div>
          <Row name="Privacy" onClick={() => nav.push('privacy')} />
          <Row name="Send feedback" href={FEEDBACK} />
          <div className="profile-foot">
            <button type="button" className="press profile-quiet" onClick={deleting.show}>
              Delete my training
            </button>
          </div>
        </div>
      </Frame>
      <BackupSheet open={backup[0]} onClose={() => backup[1](false)} />
      {importing.node}
      {deleting.node}
    </>
  )
}
