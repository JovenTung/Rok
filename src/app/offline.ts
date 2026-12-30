import type { Repository } from '../storage/repository'

// Offline support (PRD F10). The service worker (built by vite-plugin-pwa) precaches the
// whole app. A new version downloads in the background and waits; it's switched to when
// the app comes back to the front with no workout open, never in the middle of one.

/**
 * Switch to a waiting new version now? Only on coming back to the front with the calendar
 * showing: never mid-workout, and never over another screen such as an import.
 */
export function updateNow(s: { visible: boolean; waiting: boolean; controlled: boolean; workoutOpen: boolean; screenOpen: boolean }): boolean {
  return s.visible && s.waiting && s.controlled && !s.workoutOpen && !s.screenOpen
}

/**
 * Asks the browser not to clear Rok's data when space runs low (PRD §6, iPhone storage).
 * Called once the app itself shows, never on the front page: some browsers ask the visitor.
 */
export function keepData(): void {
  navigator.storage?.persisted?.().then((kept) => kept || navigator.storage.persist()).catch(() => {})
}

export function startOffline(repo: Repository): void {
  if (!('serviceWorker' in navigator)) return
  const register = () =>
    navigator.serviceWorker.register('/sw.js').then(
      (reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return
          const waiting = reg.waiting
          const now = {
            visible: true,
            waiting: !!waiting,
            controlled: !!navigator.serviceWorker.controller,
            workoutOpen: repo.openOnLaunch(Date.now()) !== null,
            // Every screen over the calendar (workout, Progress, profile and the rest) has a history entry.
            screenOpen: !!(history.state as { rok?: unknown } | null)?.rok,
          }
          if (waiting && updateNow(now)) {
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
            waiting.postMessage({ type: 'SKIP_WAITING' })
          } else reg.update().catch(() => {})
        })
      },
      (err) => console.warn('Rok: could not start offline support', err),
    )
  // After the page has loaded, so the first visit's download never slows the first paint.
  if (document.readyState === 'complete') register()
  else addEventListener('load', register, { once: true })
}
