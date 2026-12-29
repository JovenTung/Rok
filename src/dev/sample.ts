// DEV ONLY. Made-up data from design/prototype-source.html: Jan–Nov 2026 from its seed()
// rules, December 2026 exactly as in design/screens/home.png. Never bundled in production;
// scripts/size.mjs fails the build if the sentinel below shows up in dist.
import { STORE_KEY, loadDayStore } from '../storage/days'
import type { DayLog, GymType } from '../storage/types'

export const SENTINEL = 'ROK_DEV_SAMPLE'

const frac = (x: number) => x - Math.floor(x)
const pad = (n: number) => String(n).padStart(2, '0')

export function sampleDays(logged: boolean): Record<string, DayLog> {
  const days: Record<string, DayLog> = {}
  const put = (m: number, n: number, gym: GymType | null, boulder: boolean) => {
    days[`2026-${pad(m + 1)}-${pad(n)}`] = { gym, boulder, source: 'manual', updatedAt: 0 }
  }
  for (let m = 0; m < 11; m++) {
    const len = new Date(2026, m + 1, 0).getDate()
    for (let n = 1; n <= len; n++) {
      const w = (new Date(2026, m, n).getDay() + 6) % 7
      const h = Math.floor(frac(Math.sin(n * 12.9898 + m * 78.233) * 43758.5453) * 100)
      const q = m === 3 || m === 8 ? 30 : 0
      if (w === 0 && h < 80 - q) put(m, n, 'upper', false)
      if (w === 1 && h < 62) put(m, n, null, true)
      if (w === 2 && h < 60 - q) put(m, n, h < 38 ? 'lower' : 'gym', false)
      if (w === 3 && h < 70 - q) put(m, n, 'upper', h < 14)
      if (w === 4 && h < 60) put(m, n, h < 22 ? 'gym' : null, true)
      if (w === 5 && h < 16) put(m, n, 'gym', false)
    }
  }
  const december: [number, GymType | null, boolean?][] = [
    [1, 'upper'], [2, 'lower'], [3, null, true], [4, 'upper'], [7, 'gym'], [8, 'upper', true],
    [10, 'lower'], [11, null, true], [14, 'upper'], [15, 'gym'], [17, 'upper'], [18, null, true],
    [21, 'upper'], [22, 'lower'], [23, 'upper', true], [24, 'gym'], [28, 'upper'],
  ]
  for (const [n, gym, boulder] of december) put(11, n, gym, !!boulder)
  if (logged) put(11, 29, 'upper', true)
  return days
}

export function installSample(logged: boolean) {
  const store = loadDayStore(localStorage)
  localStorage.setItem(STORE_KEY, JSON.stringify({ ...store, days: sampleDays(logged) }))
  console.info(SENTINEL, logged ? 'logged' : 'home')
}
