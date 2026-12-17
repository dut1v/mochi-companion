import { describe, expect, it } from 'vitest'
import { PetDetector, PokeDetector } from './gestures'

describe('PetDetector', () => {
  it('three strokes back and forth over the head start petting after 0.7 s', () => {
    const p = new PetDetector()
    ;[[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t, true))
    expect(p.update(1000)).toBe('start')
    expect(p.update(1001)).toBeNull()
    expect(p.petting).toBe(true)
  })
  it('small or slow moves are not petting', () => {
    const small = new PetDetector()
    ;[[100, 0], [103, 250], [100, 500], [103, 750], [100, 1000]].forEach(([x, t]) => small.move(x, 50, t, true))
    expect(small.update(1000)).toBeNull()
    const slow = new PetDetector()
    ;[[100, 0], [130, 1000], [100, 2000], [130, 3000], [100, 4000]].forEach(([x, t]) => slow.move(x, 50, t, true))
    expect(slow.update(4000)).toBeNull()
  })
  it('moves outside the head do not count', () => {
    const p = new PetDetector()
    ;[[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t, false))
    expect(p.update(1000)).toBeNull()
  })
  it('ends 1 s after the last move over the head, and can start again', () => {
    const p = new PetDetector()
    const strokes = (t0: number): void =>
      [[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t0 + t, true))
    strokes(0)
    expect(p.update(1000)).toBe('start')
    expect(p.update(1999)).toBeNull()
    expect(p.update(2000)).toBe('end')
    expect(p.petting).toBe(false)
    strokes(5000)
    expect(p.update(6000)).toBe('start')
  })
  it('a move outside the head breaks the stroke series', () => {
    const p = new PetDetector()
    p.move(100, 50, 0, true); p.move(130, 50, 250, true); p.move(100, 50, 500, true)
    p.move(500, 500, 600, false)
    p.move(130, 50, 750, true); p.move(100, 50, 1000, true)
    expect(p.update(1000)).toBeNull()
  })
})

describe('PokeDetector', () => {
  it('a short click without moving is a poke after the double-click wait', () => {
    const k = new PokeDetector()
    k.down(500, 500, 0, 'head')
    k.up(501, 500, 120)
    expect(k.update(619)).toBeNull()
    expect(k.update(620)).toEqual({ where: 'head' })
    expect(k.update(700)).toBeNull()
  })
  it('a double-click is not a poke', () => {
    const a = new PokeDetector()
    a.down(500, 500, 0, 'body'); a.up(500, 500, 80); a.down(500, 500, 200, 'body'); a.up(500, 500, 280); a.doubleClick()
    expect(a.update(2000)).toBeNull()
    const b = new PokeDetector()
    b.down(500, 500, 0, 'body'); b.up(500, 500, 80); b.doubleClick()
    expect(b.update(2000)).toBeNull()
  })
  it('dragging the window is not a poke even though the window follows the mouse', () => {
    const k = new PokeDetector()
    k.down(500, 500, 0, 'body')
    k.move(530, 500)
    k.up(530, 500, 200)
    expect(k.update(2000)).toBeNull()
  })
  it('a long press is not a poke; jitter within 5 px is', () => {
    const long = new PokeDetector()
    long.down(500, 500, 0, 'body'); long.up(500, 500, 301)
    expect(long.update(2000)).toBeNull()
    const jitter = new PokeDetector()
    jitter.down(500, 500, 0, 'body'); jitter.move(504, 503); jitter.up(503, 503, 100)
    expect(jitter.update(600)).toEqual({ where: 'body' })
  })
  it('a drag that returns to the start point is still not a poke', () => {
    const k = new PokeDetector()
    k.down(500, 500, 0, 'body'); k.move(540, 500); k.move(500, 500); k.up(500, 500, 100)
    expect(k.update(2000)).toBeNull()
  })
})
