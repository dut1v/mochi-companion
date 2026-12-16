// Quiet mode: a pure state machine. Time is a parameter, effects are injected.

export const QUIET_ENTER_MS = 3000
export const QUIET_EXIT_MS = 30_000
export const PEEK_UNLOAD_MS = 120_000
export const PEEK_MAX_MS = 120_000

export interface QuietModeDeps {
  hide(): void
  show(peek: boolean): void
  interrupt(): void
  unloadModels(): void
  loadModels(): void
  wake(): void
  ended(ms: number): void
  log(line: string): void
}

export type QuietReason = 'off' | 'auto' | 'manual'

export class QuietMode {
  private _active = false
  private _reason: QuietReason = 'off'
  private _peeking = false
  private noticePeek = false
  private _manual = false
  private autoCond = false
  private enterSince: number | null = null
  private exitSince: number | null = null
  private enteredAt = 0
  private peekStart = 0
  private unloadAt: number | null = null

  constructor(
    private readonly deps: QuietModeDeps,
    private readonly opts: { autoFullscreen: boolean }
  ) {}

  get active(): boolean {
    return this._active
  }
  get reason(): QuietReason {
    return this._reason
  }
  get peeking(): boolean {
    return this._peeking
  }
  get manual(): boolean {
    return this._manual
  }

  sample(s: { fullscreen: boolean; gameRunning: boolean }, now: number): void {
    this.autoCond = (s.fullscreen && this.opts.autoFullscreen) || s.gameRunning
    if (!this._active) {
      if (!this.autoCond) {
        this.enterSince = null
        return
      }
      if (this.enterSince === null) this.enterSince = now
      if (now - this.enterSince >= QUIET_ENTER_MS) this.enter('auto', now)
      return
    }
    if (this.autoCond) {
      this.exitSince = null
      return
    }
    if (this.exitSince === null) this.exitSince = now
    if (!this._manual && now - this.exitSince >= QUIET_EXIT_MS) this.exit(now)
  }

  setManual(on: boolean, now: number): void {
    this._manual = on
    if (on) {
      if (this._active) this._reason = 'manual'
      else this.enter('manual', now)
      return
    }
    if (!this._active) return
    if (this.autoCond) {
      this._reason = 'auto'
      this.exitSince = null
    } else {
      this.exit(now)
    }
  }

  hotkey(now: number): boolean {
    if (!this._active) return false
    if (this._peeking) {
      if (!this.noticePeek) return false
      // a notice peek becomes a normal one: wake the models and restart the clock
      this.noticePeek = false
      this.deps.wake()
      this.peekStart = now
      return true
    }
    this.deps.show(true)
    this.deps.wake()
    this._peeking = true
    this.peekStart = now
    this.unloadAt = null
    return true
  }

  /** Show her for a notice without loading the models; true if shown. */
  showForNotice(now: number): boolean {
    if (!this._active || this._peeking) return false
    this.deps.show(true)
    this._peeking = true
    this.noticePeek = true
    this.peekStart = now
    this.unloadAt = null
    return true
  }

  rendererIdle(now: number): void {
    if (this._peeking) this.endPeek(now)
  }

  tick(now: number): void {
    if (this._peeking && now - this.peekStart >= PEEK_MAX_MS) this.endPeek(now)
    if (this.unloadAt !== null && now >= this.unloadAt) {
      this.unloadAt = null
      this.deps.unloadModels()
    }
  }

  private endPeek(now: number): void {
    this.deps.hide()
    this._peeking = false
    // a notice peek never loaded anything, so there is nothing to unload
    this.unloadAt = this.noticePeek ? null : now + PEEK_UNLOAD_MS
    this.noticePeek = false
  }

  private enter(reason: 'auto' | 'manual', now: number): void {
    this._active = true
    this._reason = reason
    this.enteredAt = now
    this.enterSince = null
    this.exitSince = null
    this.deps.interrupt()
    this.deps.hide()
    this.deps.unloadModels()
    this.deps.log(`[quiet] on (${reason})`)
  }

  private exit(now: number): void {
    const ms = now - this.enteredAt
    this._active = false
    this._reason = 'off'
    this._peeking = false
    this.noticePeek = false
    this.unloadAt = null
    this.enterSince = null
    this.exitSince = null
    this.deps.show(false)
    this.deps.loadModels()
    this.deps.ended(ms)
    this.deps.log(`[quiet] off after ${Math.round(ms / 60000)} min`)
  }
}
