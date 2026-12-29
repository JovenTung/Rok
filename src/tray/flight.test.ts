import { describe, expect, it } from 'vitest'
import { FLY, POP } from '../app/animate'
import { JUG, PLATE, flightFrames, land, launch, pose } from './flight'

describe('launch and land', () => {
  const rect = { x: 10, y: 700, width: 64, height: 64 }

  it('hands the tray position to the day once', () => {
    launch('2026-12-29', 'plate', rect, 1000)
    expect(land('2026-12-29', 'plate', 1100)).toEqual(rect)
    expect(land('2026-12-29', 'plate', 1100)).toBeNull()
  })
  it('only lands the kind that was launched', () => {
    launch('2026-12-29', 'jug', rect, 1000)
    expect(land('2026-12-29', 'plate', 1100)).toBeNull()
    expect(land('2026-12-29', 'jug', 1100)).toEqual(rect)
  })
  it('only lands on the day it was sent to', () => {
    launch('2026-12-29', 'plate', rect, 1000)
    expect(land('2026-12-28', 'plate', 1100)).toBeNull()
  })
  it('forgets a launch nobody landed within a second', () => {
    launch('2026-12-29', 'plate', rect, 1000)
    expect(land('2026-12-29', 'plate', 2001)).toBeNull()
  })
})

describe('pose', () => {
  it('always writes translate, rotate, scale so keyframes interpolate per function', () => {
    expect(pose(PLATE.on)).toBe('translate(0px,0px) rotate(0deg) scale(1)')
    expect(pose(JUG.both, -180)).toBe('translate(13.5px,14px) rotate(-180deg) scale(0.5)')
  })
})

describe('flightFrames', () => {
  it('starts the plate on the tray slot, turned and scaled to its size', () => {
    const tray = { x: 100, y: 700, width: 64, height: 64 }
    const cell = { x: 300, y: 400, width: 42, height: 42 }
    const { frames, duration } = flightFrames(tray, cell, PLATE.on)
    expect(duration).toBe(600)
    expect(frames[0]).toMatchObject({ offset: 0, transform: 'translate(-189px,311px) rotate(-180deg) scale(1.5238)', easing: FLY })
    expect(frames[1]).toMatchObject({ offset: 0.7, transform: 'translate(0px,-6px) rotate(0deg) scale(1.05)', easing: FLY })
    expect(frames.at(-1)).toMatchObject({ offset: 1, transform: 'translate(0px,0px) rotate(0deg) scale(1)' })
  })

  it('lands the jug in the centre, then shrinks it to the plate edge', () => {
    const tray = { x: 280, y: 706, width: 66, height: 52 }
    const atEdge = { x: 200, y: 300, width: 23, height: 23 }
    const { frames, duration } = flightFrames(tray, atEdge, JUG.both, JUG.on)
    expect(duration).toBe(1100)
    expect(frames[0].transform).toBe('translate(115px,434.5px) rotate(-180deg) scale(1.4348)')
    expect(frames[2]).toMatchObject({ transform: pose(JUG.on), easing: POP })
    expect(frames[2].offset).toBeCloseTo(600 / 1100)
    expect(frames.at(-1)).toMatchObject({ offset: 1, transform: pose(JUG.both) })
  })

  it('uses only transform in every keyframe', () => {
    const { frames } = flightFrames({ x: 0, y: 0, width: 64, height: 64 }, { x: 0, y: 0, width: 42, height: 42 }, PLATE.on)
    for (const f of frames) expect(Object.keys(f).every((k) => ['easing', 'offset', 'transform'].includes(k))).toBe(true)
  })
})
