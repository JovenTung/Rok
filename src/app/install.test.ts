import { describe, expect, it } from 'vitest'
import { wantsInstallHint, type Device } from './install'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

const device = (d: Partial<Device>): Device => ({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5, standalone: false, ...d })

describe('wantsInstallHint', () => {
  it('shows in Safari on an iPhone that has not seen it', () => {
    expect(wantsInstallHint(device({}), false)).toBe(true)
  })
  it('shows in other iPhone browsers too, which also add to the Home Screen through Share', () => {
    expect(wantsInstallHint(device({ userAgent: IPHONE_CHROME }), false)).toBe(true)
  })
  it('shows on an iPad that asks for desktop sites (it says it is a Mac with touch)', () => {
    expect(wantsInstallHint(device({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 5 }), false)).toBe(true)
  })
  it('never shows once installed, once seen, on a Mac or on Android', () => {
    expect(wantsInstallHint(device({ standalone: true }), false)).toBe(false)
    expect(wantsInstallHint(device({}), true)).toBe(false)
    expect(wantsInstallHint(device({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }), false)).toBe(false)
    expect(wantsInstallHint(device({ userAgent: ANDROID, platform: 'Linux armv8l' }), false)).toBe(false)
  })
})
