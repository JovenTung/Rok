import { useEffect } from 'react'
import { repository } from '../storage/repository'
import { Home } from './Home'
import { keepData } from './offline'
import { applyTheme, resolveTheme, systemIsDark, watchSystemTheme } from './theme'

export function App() {
  useEffect(() => {
    if (import.meta.env.PROD) keepData()
    const repo = repository()
    // The head script already set the theme; this keeps it right if the store says otherwise.
    applyTheme(resolveTheme(repo.getDays().settings.theme, systemIsDark()), false)
    return watchSystemTheme((dark) => {
      if (repo.getDays().settings.theme === 'system') applyTheme(dark ? 'dark' : 'light', true)
    })
  }, [])
  return <Home />
}
