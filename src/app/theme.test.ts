import { describe, expect, it } from 'vitest'
import { nextThemeSetting, resolveTheme } from './theme'

describe('resolveTheme', () => {
  it.each([
    ['system', false, 'light'],
    ['system', true, 'dark'],
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
  ] as const)('%s with system dark=%s is %s', (setting, systemDark, out) => {
    expect(resolveTheme(setting, systemDark)).toBe(out)
  })
})

describe('nextThemeSetting', () => {
  it('flips against a light phone', () => {
    expect(nextThemeSetting('system', false)).toBe('dark')
    expect(nextThemeSetting('dark', false)).toBe('system')
    expect(nextThemeSetting('light', false)).toBe('dark')
  })
  it('flips against a dark phone', () => {
    expect(nextThemeSetting('system', true)).toBe('light')
    expect(nextThemeSetting('light', true)).toBe('system')
    expect(nextThemeSetting('dark', true)).toBe('light')
  })
})
