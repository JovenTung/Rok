// The one-time install hint (PRD F10). iPhone browsers can only install from the Share
// menu, and Safari and the installed app keep separate data, so it's shown before the
// first log, once, and never in the installed app.

export const HINT_KEY = 'rok.hint'

export interface Device {
  userAgent: string
  platform: string
  maxTouchPoints: number
  /** Running as the installed Home Screen app. */
  standalone: boolean
}

export function isIOS(d: Device): boolean {
  // An iPad asking for desktop sites reports itself as a Mac, but Macs have no touch screen.
  return /iPhone|iPad|iPod/.test(d.userAgent) || (d.platform === 'MacIntel' && d.maxTouchPoints > 1)
}

export function wantsInstallHint(d: Device, seen: boolean): boolean {
  return isIOS(d) && !d.standalone && !seen
}

export function thisDevice(): Device {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
  }
}

export function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

export function markHintSeen(): void {
  try {
    localStorage.setItem(HINT_KEY, '1')
  } catch {
    /* it shows again next time: harmless */
  }
}
