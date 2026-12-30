import { CONTACT_EMAIL } from '../app/contact'
import { Frame, ScreenHeader } from '../app/Screen'
import type { ScreenProps } from '../app/useScreens'
import '../styles/privacy.css'

// Privacy (PRD-next Part 4, design/screens/privacy.png). The words are the design's, with
// one change: the Supabase project is in Tokyo. If the app adds a service or stores
// something new, this page changes in the same commit.

export const UPDATED = '31 December 2026'

function PrivacyText() {
  return (
    <div className="privacy">
      <p className="privacy-lead">Everything stays on your phone unless you sign in.</p>
      <h2>If you sign in</h2>
      <p>Rok stores your email, your name if you add one, and your days, workouts, exercises and plates. That is what brings your training back on a new phone.</p>
      <h2>Who handles it</h2>
      <p>Supabase stores your training in Tokyo. Resend emails your sign-in codes. Vercel hosts the site and keeps short-term visit records, such as IP addresses.</p>
      <h2>Ads and tracking</h2>
      <p>There are none, and your training is never sold.</p>
      <h2>Deleting it</h2>
      <p>Go to Profile, then Delete account. Everything online is removed straight away.</p>
      <h2>Questions</h2>
      <p>
        Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <p className="privacy-date">Updated {UPDATED}</p>
    </div>
  )
}

/** From the profile, over the app. */
export function Screen({ open, covered, nav }: ScreenProps) {
  return (
    <Frame open={open} covered={covered} label="Privacy">
      <ScreenHeader title="Privacy" backLabel="Back to profile" onBack={nav.back} />
      <PrivacyText />
    </Frame>
  )
}

/** At /privacy, on its own: it opens without the app being set up, and Back goes to the calendar. */
export function PrivacyPage() {
  return (
    <main className="privacy-page" aria-label="Privacy">
      <header className="screen-header">
        <button type="button" className="press icon-btn" aria-label="Open my calendar" onClick={() => location.assign('/')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className="screen-title font-display">Privacy</h1>
      </header>
      <PrivacyText />
    </main>
  )
}
