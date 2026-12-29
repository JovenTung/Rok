import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { startOffline } from './app/offline'
import { repository } from './storage/repository'
import './styles/app.css'

async function boot() {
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
  }
  // Load (and migrate) the day store before the first render, so the first frame is right.
  repository().getDays()
  if (import.meta.env.PROD) startOffline(repository())
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

boot()
