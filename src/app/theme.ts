import type { ThemeSetting } from '../storage/types'
import { reducedMotion } from './animate'

export type Resolved = 'light' | 'dark'

const BG: Record<Resolved, string> = { light: '#e6ecf3', dark: '#151b27' }
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function resolveTheme(setting: ThemeSetting, systemDark: boolean): Resolved {
  if (setting === 'system') return systemDark ? 'dark' : 'light'
  return setting
}

/** Flip light and dark. Landing on the phone's own setting means "follow the phone" again. */
export function nextThemeSetting(setting: ThemeSetting, systemDark: boolean): ThemeSetting {
  const flipped: Resolved = resolveTheme(setting, systemDark) === 'dark' ? 'light' : 'dark'
  return flipped === (systemDark ? 'dark' : 'light') ? 'system' : flipped
}

export function systemIsDark(): boolean {
  return matchMedia(DARK_QUERY).matches
}

export function currentTheme(): Resolved {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function applyTheme(r: Resolved, animate: boolean): void {
  if (r === currentTheme()) return
  const set = () => {
    const root = document.documentElement
    root.dataset.theme = r
    root.style.colorScheme = r
    document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.setAttribute('content', BG[r])
  }
  if (animate && !reducedMotion() && typeof document.startViewTransition === 'function') {
    document.startViewTransition(set)
  } else {
    set()
  }
}

export function watchSystemTheme(cb: (systemDark: boolean) => void): () => void {
  const q = matchMedia(DARK_QUERY)
  const onChange = (e: MediaQueryListEvent) => cb(e.matches)
  q.addEventListener('change', onChange)
  return () => q.removeEventListener('change', onChange)
}
