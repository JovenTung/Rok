import { describe, expect, it } from 'vitest'
import type { Device } from '../app/install'
import { countsLine } from '../calendar/counts'
import { DEMO_START, demoBar, demoCounts, demoLogs, demoTap, demoWeek, inAppBrowser, mainButton, type Demo } from './demo'

// The front page's demo (PRD-next Part 5). Pure: it never touches storage.

const THIS_WEEK = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']

describe('demoWeek', () => {
  it('is Monday to Sunday of the week holding today, from local date parts', () => {
    expect(demoWeek(new Date(2026, 11, 31, 23, 59))).toEqual(THIS_WEEK)
    expect(demoWeek(new Date(2026, 11, 28, 0, 1))).toEqual(THIS_WEEK)
    expect(demoWeek(new Date(2027, 0, 3, 23, 59))).toEqual(THIS_WEEK)
  })
  it('keeps seven different days across the change to summer time', () => {
    // Melbourne moves its clocks forward on Sunday 4 October 2026.
    expect(demoWeek(new Date(2026, 9, 4, 12))).toEqual([
      '2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
    ])
  })
})

describe('the demo', () => {
  it('starts with Upper, a bouldering day and Lower', () => {
    expect(DEMO_START).toEqual({ week: 0, days: ['upper', 'jug', 'lower'] })
    expect(countsLine(demoCounts(DEMO_START))).toBe('2 gym days, 1 bouldering')
  })

  it('fills the next day with each tap', () => {
    const d = demoTap(DEMO_START, 'gym')
    expect(d).toEqual({ week: 0, days: ['upper', 'jug', 'lower', 'gym'] })
    expect(DEMO_START.days).toHaveLength(3)
    expect(demoCounts(demoTap(d, 'jug'))).toEqual({ gym: 3, boulder: 2 })
  })

  it('starts a new week on the tap after the seventh day', () => {
    let d: Demo = DEMO_START
    for (const p of ['gym', 'upper', 'lower', 'jug'] as const) d = demoTap(d, p)
    expect(d.days).toHaveLength(7)
    expect(demoTap(d, 'lower')).toEqual({ week: 1, days: ['lower'] })
    expect(countsLine(demoCounts(demoTap(d, 'jug')))).toBe('0 gym days, 1 bouldering')
  })

  it('puts each gym day on the bar, in order, and the jug adds nothing', () => {
    expect(demoBar(DEMO_START, THIS_WEEK)).toEqual([
      { key: '2026-12-28', colour: 'blue' },
      { key: '2026-12-30', colour: 'red' },
    ])
    expect(demoBar(demoTap(DEMO_START, 'jug'), THIS_WEEK)).toEqual(demoBar(DEMO_START, THIS_WEEK))
    expect(demoBar(demoTap(DEMO_START, 'gym'), THIS_WEEK)).toEqual([
      { key: '2026-12-28', colour: 'blue' },
      { key: '2026-12-30', colour: 'red' },
      { key: '2026-12-31', colour: 'yellow' },
    ])
  })

  it('draws the days as the calendar would', () => {
    const logs = demoLogs(DEMO_START, THIS_WEEK)
    expect(logs['2026-12-28']).toMatchObject({ gym: 'upper', boulder: false })
    expect(logs['2026-12-29']).toMatchObject({ gym: null, boulder: true })
    expect(logs['2026-12-30']).toMatchObject({ gym: 'lower', boulder: false })
    expect(Object.keys(logs)).toEqual(THIS_WEEK.slice(0, 3))
  })
})

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

const device = (userAgent: string, d: Partial<Device> = {}): Device => ({ userAgent, platform: 'iPhone', maxTouchPoints: 5, standalone: false, ...d })

describe('mainButton', () => {
  it('is Add to Home Screen on an iPhone or iPad, whatever the browser offers', () => {
    expect(mainButton(device(IPHONE), { canInstall: false, phone: true })).toBe('home-screen')
    expect(mainButton(device(IPHONE_CHROME), { canInstall: true, phone: true })).toBe('home-screen')
    expect(mainButton(device(MAC, { platform: 'MacIntel', maxTouchPoints: 5 }), { canInstall: false, phone: true })).toBe('home-screen')
  })
  it('is Install Rok on a phone whose browser offers to install', () => {
    expect(mainButton(device(ANDROID, { platform: 'Linux armv81' }), { canInstall: true, phone: true })).toBe('install')
  })
  it('is Start using Rok on a computer, or a phone that can’t install', () => {
    expect(mainButton(device(ANDROID, { platform: 'Linux armv81' }), { canInstall: false, phone: true })).toBe('start')
    expect(mainButton(device(WINDOWS, { platform: 'Win32', maxTouchPoints: 0 }), { canInstall: true, phone: false })).toBe('start')
    expect(mainButton(device(MAC, { platform: 'MacIntel', maxTouchPoints: 0 }), { canInstall: false, phone: false })).toBe('start')
  })
})

describe('inAppBrowser', () => {
  it('spots links opened inside Instagram, Facebook, WeChat and similar apps', () => {
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 Instagram 361.0.0.32.110 (iPhone15,2; iOS 18_2; en_AU; en; scale=3.00; 1179x2556; 677004521)')).toBe(true)
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 [FBAN/FBIOS;FBAV/493.0.0.43.105;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.2]')).toBe(true)
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54(0x18003631) NetType/WIFI Language/zh_CN')).toBe(true)
  })
  it('spots Threads, which calls itself Barcelona', () => {
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 Barcelona 361.0.0.32.110 (iPhone15,2; iOS 18_2; en_AU; en; scale=3.00; 1179x2556; 677004521)')).toBe(true)
  })
  it('spots any other app on an iPhone or iPad that opens pages itself, without Safari', () => {
    // An app's own web view names no browser; Safari, Chrome, Firefox and Edge all say Safari/.
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')).toBe(true)
    expect(inAppBrowser('Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SomeApp/2.1')).toBe(true)
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15')).toBe(false)
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/131.0.2903.92 Version/18.0 Mobile/15E148 Safari/604.1')).toBe(false)
  })
  it('leaves Safari and other real browsers alone', () => {
    expect(inAppBrowser(IPHONE)).toBe(false)
    expect(inAppBrowser(IPHONE_CHROME)).toBe(false)
    expect(inAppBrowser(ANDROID)).toBe(false)
  })
})
