// Mouse gesture recognition: petting (strokes over the head) and poking (short click).
// Pure logic: times and coordinates come from the caller.

export const PET_REVERSALS = 3
export const PET_WINDOW_MS = 1500
export const PET_MIN_MS = 700
export const PET_MIN_SEGMENT_PX = 10
export const PET_END_MS = 1000

export class PetDetector {
  petting = false
  private seriesStart: number | null = null
  private lastX = 0
  private lastT = 0
  private dir = 0
  private segStartX = 0
  private reversals: number[] = []
  private lastHeadMove = 0
  private pendingStart = false

  /** A mouse move with no button pressed. `overHead` = inside the head circle. Client px. */
  move(x: number, _y: number, t: number, overHead: boolean): void {
    if (!overHead) {
      this.resetSeries()
      return
    }
    // Long silence between head moves starts a new series.
    if (this.seriesStart !== null && t - this.lastT > PET_WINDOW_MS) this.resetSeries()
    this.lastHeadMove = t
    if (this.seriesStart === null) {
      this.seriesStart = t
      this.segStartX = x
    } else {
      const dx = x - this.lastX
      const dir = Math.sign(dx)
      if (dir !== 0) {
        if (this.dir !== 0 && dir !== this.dir) {
          if (Math.abs(this.lastX - this.segStartX) >= PET_MIN_SEGMENT_PX) this.reversals.push(t)
          this.segStartX = this.lastX
        }
        this.dir = dir
      }
    }
    this.lastX = x
    this.lastT = t
    this.check(t)
  }

  /** 'start' once per session; 'end' PET_END_MS after the last move over the head. */
  update(t: number): 'start' | 'end' | null {
    this.check(t)
    if (this.pendingStart) {
      this.pendingStart = false
      return 'start'
    }
    if (this.petting && t - this.lastHeadMove >= PET_END_MS) {
      this.petting = false
      this.resetSeries()
      return 'end'
    }
    return null
  }

  private check(t: number): void {
    if (this.petting || this.seriesStart === null) return
    if (t - this.seriesStart < PET_MIN_MS) return
    const recent = this.reversals.filter((r) => t - r <= PET_WINDOW_MS).length
    if (recent >= PET_REVERSALS) {
      this.petting = true
      this.pendingStart = true
    }
  }

  private resetSeries(): void {
    this.seriesStart = null
    this.dir = 0
    this.reversals = []
  }
}

export const POKE_MAX_PRESS_MS = 300
export const POKE_MAX_MOVE_PX = 5
export const POKE_DBLCLICK_WAIT_MS = 500

export type Where = 'head' | 'body'

export class PokeDetector {
  private press: { x: number; y: number; t: number; where: Where; maxDist: number } | null = null
  private pending: { where: Where; readyAt: number } | null = null

  down(screenX: number, screenY: number, t: number, where: Where): void {
    // A second click while a poke waits is part of a double-click.
    if (this.pending) {
      this.pending = null
      this.press = null
      return
    }
    this.press = { x: screenX, y: screenY, t, where, maxDist: 0 }
  }

  move(screenX: number, screenY: number): void {
    if (!this.press) return
    this.press.maxDist = Math.max(this.press.maxDist, Math.hypot(screenX - this.press.x, screenY - this.press.y))
  }

  up(screenX: number, screenY: number, t: number): void {
    const p = this.press
    this.press = null
    if (!p) return
    const dist = Math.max(p.maxDist, Math.hypot(screenX - p.x, screenY - p.y))
    if (t - p.t <= POKE_MAX_PRESS_MS && dist <= POKE_MAX_MOVE_PX) {
      this.pending = { where: p.where, readyAt: t + POKE_DBLCLICK_WAIT_MS }
    }
  }

  doubleClick(): void {
    this.pending = null
  }

  /** The poke, once the double-click wait has passed without a second click. */
  update(t: number): { where: Where } | null {
    if (this.pending && t >= this.pending.readyAt) {
      const { where } = this.pending
      this.pending = null
      return { where }
    }
    return null
  }
}
