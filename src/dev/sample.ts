// DEV ONLY. Made-up data from design/prototype-source.html: Jan–Nov 2026 from its seed()
// rules, December 2026 exactly as in the design screens. Never bundled in production;
// scripts/size.mjs fails the build if the sentinel below shows up in dist.
import { STORE_KEY, loadDayStore } from '../storage/days'
import { defaultTypes, SPLITS } from '../storage/plates'
import type { DayLog, DayStore, SessionType } from '../storage/types'

export const SENTINEL = 'ROK_DEV_SAMPLE'

/** home: home.png · logged: home-logged.png · ppl: home-push-pull-legs.png ·
 *  five: home-five-plates.png · fresh: nothing logged, the split chooser shows. */
export type SampleMode = 'home' | 'logged' | 'ppl' | 'five' | 'fresh'

const frac = (x: number) => x - Math.floor(x)
const pad = (n: number) => String(n).padStart(2, '0')

type Put = (m: number, n: number, gym: string | null, boulder: boolean) => void

function seedYear(put: Put, rename: (id: string) => string) {
  for (let m = 0; m < 11; m++) {
    const len = new Date(2026, m + 1, 0).getDate()
    for (let n = 1; n <= len; n++) {
      const w = (new Date(2026, m, n).getDay() + 6) % 7
      const h = Math.floor(frac(Math.sin(n * 12.9898 + m * 78.233) * 43758.5453) * 100)
      const q = m === 3 || m === 8 ? 30 : 0
      if (w === 0 && h < 80 - q) put(m, n, rename('upper'), false)
      if (w === 1 && h < 62) put(m, n, null, true)
      if (w === 2 && h < 60 - q) put(m, n, rename(h < 38 ? 'lower' : 'gym'), false)
      if (w === 3 && h < 70 - q) put(m, n, rename('upper'), h < 14)
      if (w === 4 && h < 60) put(m, n, h < 22 ? rename('gym') : null, true)
      if (w === 5 && h < 16) put(m, n, rename('gym'), false)
    }
  }
}

/** Gym, Upper and Lower days: version 1 data, and what the migration tests feed in. */
export function sampleDays(logged: boolean): Record<string, DayLog> {
  const days: Record<string, DayLog> = {}
  const put: Put = (m, n, gym, boulder) => {
    days[`2026-${pad(m + 1)}-${pad(n)}`] = { gym, boulder, source: 'manual', updatedAt: 0 }
  }
  seedYear(put, (id) => id)
  const december: [number, string | null, boolean?][] = [
    [1, 'upper'], [2, 'lower'], [3, null, true], [4, 'upper'], [7, 'gym'], [8, 'upper', true],
    [10, 'lower'], [11, null, true], [14, 'upper'], [15, 'gym'], [17, 'upper'], [18, null, true],
    [21, 'upper'], [22, 'lower'], [23, 'upper', true], [24, 'gym'], [28, 'upper'],
  ]
  for (const [n, gym, boulder] of december) put(11, n, gym, !!boulder)
  if (logged) put(11, 29, 'upper', true)
  return days
}

const PPL_RENAME: Record<string, string> = { upper: 'push', lower: 'legs', gym: 'pull' }

function splitDays(five: boolean): Record<string, DayLog> {
  const days: Record<string, DayLog> = {}
  const put: Put = (m, n, gym, boulder) => {
    days[`2026-${pad(m + 1)}-${pad(n)}`] = { gym, boulder, source: 'manual', updatedAt: 0 }
  }
  seedYear(put, (id) => PPL_RENAME[id])
  const december: [number, string | null, boolean?][] = [
    [1, 'push'], [2, 'legs'], [3, null, true], [4, 'push'], [7, five ? 'full' : 'pull'], [8, 'push', true],
    [10, 'legs'], [11, null, true], [14, 'push'], [15, five ? 'arms' : 'pull'], [17, 'push'], [18, null, true],
    [21, 'pull'], [22, 'legs'], [23, 'pull', true], [24, five ? 'full' : 'push'], [28, 'pull'],
  ]
  for (const [n, gym, boulder] of december) put(11, n, gym, !!boulder)
  return days
}

function fivePlates(): SessionType[] {
  return [
    ...SPLITS[1].plates.map((p) => ({ ...p, areas: [...p.areas] })),
    { id: 'arms', name: 'Arms', colour: 'purple', areas: ['push', 'pull'], archived: false },
    { id: 'full', name: 'Full body', colour: 'pink', areas: [], archived: false },
  ]
}

function sampleStore(mode: SampleMode, theme: DayStore['settings']['theme']): DayStore {
  const settings = { theme, splitChosen: mode !== 'fresh' }
  if (mode === 'fresh') return { version: 2, types: defaultTypes(), days: {}, settings }
  if (mode === 'ppl' || mode === 'five') {
    const types = mode === 'five' ? fivePlates() : SPLITS[1].plates.map((p) => ({ ...p, areas: [...p.areas] }))
    return { version: 2, types, days: splitDays(mode === 'five'), settings }
  }
  return { version: 2, types: defaultTypes(), days: sampleDays(mode === 'logged'), settings }
}

export function installSample(raw: string) {
  const mode: SampleMode = (['logged', 'ppl', 'five', 'fresh'] as const).find((m) => m === raw) ?? 'home'
  const { theme } = loadDayStore(localStorage).settings
  localStorage.setItem(STORE_KEY, JSON.stringify(sampleStore(mode, theme)))
  console.info(SENTINEL, mode)
}
