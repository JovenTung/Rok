import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { CrashBoundary, CrashScreen, NotFound } from './app/Crash'
import { startOffline } from './app/offline'
import { repository } from './storage/repository'
import './styles/app.css'

async function boot() {
  // New visitors, and anyone at ?welcome, see the front page first (PRD-next Part 5). The
  // script in index.html decided before the first paint; only they fetch its code.
  const front = document.documentElement.dataset.front
  const frontPage = front ? import('./front/FrontPage') : null
  frontPage?.catch(() => {}) // handled where it's awaited
  let DevCrash: ComponentType | null = null
  if (import.meta.env.DEV) {
    // Dev only: ?sample loads the data behind design/screens/home.png; =logged, =ppl, =five
    // and =fresh load the other screens' data (see src/dev/sample.ts).
    const params = new URLSearchParams(location.search)
    const mode = params.get('sample')
    if (mode !== null) {
      const { installSample } = await import('./dev/sample')
      await installSample(mode)
      params.delete('sample')
      history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : ''))
    }
    DevCrash = (await import('./dev/crash')).DevCrash
  }
  if (import.meta.env.PROD) startOffline(repository())
  const root = createRoot(document.getElementById('root')!)
  const show = (node: React.ReactNode) => root.render(<StrictMode>{node}</StrictMode>)

  // /privacy opens on its own, without setting the app up (PRD-next Part 4). Any other
  // address but / is Page not found; the host sends it with a 404 status.
  const path = location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/privacy') {
    try {
      const { PrivacyPage } = await import('./privacy/PrivacyScreen')
      show(
        <CrashBoundary>
          <PrivacyPage />
        </CrashBoundary>,
      )
    } catch {
      show(<CrashScreen />)
    }
    return
  }
  if (path !== '/' && path !== '/index.html') return show(<NotFound />)

  // Load (and migrate) the day store before the first render, so the first frame is right.
  repository().getDays()
  const app = (
    <>
      <App />
      {DevCrash && <DevCrash />}
    </>
  )
  if (frontPage) {
    try {
      const { FrontPage } = await frontPage
      return show(
        <CrashBoundary>
          <FrontPage welcome={front === 'welcome'}>{app}</FrontPage>
        </CrashBoundary>,
      )
    } catch (err) {
      console.warn('Rok: could not load the front page', err)
    }
  }
  show(<CrashBoundary>{app}</CrashBoundary>)
}

boot()
