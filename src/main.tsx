import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles/app.css'

async function boot() {
  if (import.meta.env.DEV) {
    // Dev only: ?sample loads the data behind design/screens/home.png, ?sample=logged the dark one.
    const params = new URLSearchParams(location.search)
    const mode = params.get('sample')
    if (mode !== null) {
      const { installSample } = await import('./dev/sample')
      installSample(mode === 'logged')
      params.delete('sample')
      history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : ''))
    }
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

boot()
