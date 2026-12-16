import { describe, it, expect } from 'vitest'
import { QuietMode, QUIET_ENTER_MS, QUIET_EXIT_MS, PEEK_UNLOAD_MS, PEEK_MAX_MS } from './quiet-mode'

function make(autoFullscreen = true) {
  const calls: string[] = []
  const logs: string[] = []
  const q = new QuietMode(
    {
      hide: () => calls.push('hide'),
      show: (peek) => calls.push(`show(${peek})`),
      interrupt: () => calls.push('interrupt'),
      unloadModels: () => calls.push('unloadModels'),
      loadModels: () => calls.push('loadModels'),
      wake: () => calls.push('wake'),
      ended: (ms) => calls.push(`ended(${ms})`),
      log: (l) => logs.push(l)
    },
    { autoFullscreen }
  )
  return { q, calls, logs }
}

const FS = { fullscreen: true, gameRunning: false }
const NO = { fullscreen: false, gameRunning: false }
const GAME = { fullscreen: false, gameRunning: true }

describe('QuietMode', () => {
  it('exposes the agreed constants', () => {
    expect(QUIET_ENTER_MS).toBe(3000)
    expect(QUIET_EXIT_MS).toBe(30_000)
    expect(PEEK_UNLOAD_MS).toBe(120_000)
    expect(PEEK_MAX_MS).toBe(120_000)
  })

  it('3 s of fullscreen enters quiet mode', () => {
    const { q, calls, logs } = make()
    q.sample(FS, 0)
    q.sample(FS, 1500)
    expect(q.active).toBe(false)
    q.sample(FS, 3000)
    expect(q.active).toBe(true)
    expect(q.reason).toBe('auto')
    expect(calls).toEqual(['interrupt', 'hide', 'unloadModels'])
    expect(logs).toEqual(['[quiet] on (auto)'])
    q.sample(FS, 4500)
    expect(calls).toEqual(['interrupt', 'hide', 'unloadModels'])
  })

  it('a non-fullscreen sample restarts the countdown', () => {
    const { q } = make()
    q.sample(FS, 0)
    q.sample(NO, 1500)
    q.sample(FS, 3000)
    q.sample(FS, 4500)
    expect(q.active).toBe(false)
    q.sample(FS, 6000)
    expect(q.active).toBe(true)
  })

  it('autoFullscreen off ignores fullscreen but not games', () => {
    const { q } = make(false)
    q.sample(FS, 0)
    q.sample(FS, 3000)
    q.sample(FS, 10_000)
    expect(q.active).toBe(false)
    q.sample({ fullscreen: true, gameRunning: true }, 11_000)
    q.sample({ fullscreen: true, gameRunning: true }, 14_000)
    expect(q.active).toBe(true)
  })

  it('a short Alt+Tab out of the game does not show her', () => {
    const { q, calls } = make()
    q.sample(FS, 0)
    q.sample(FS, 3000)
    calls.length = 0
    for (let t = 10_000; t <= 39_000; t += 1500) q.sample(NO, t)
    q.sample(NO, 39_000) // 29 s since the first false sample
    expect(calls).toEqual([])
    expect(q.active).toBe(true)
    q.sample(FS, 40_000)
    q.sample(NO, 41_500)
    q.sample(NO, 70_000) // countdown restarted by the true sample
    expect(q.active).toBe(true)
    expect(calls).toEqual([])
  })

  it('30 s without fullscreen exits and reports how long it lasted', () => {
    const { q, calls, logs } = make()
    q.sample(FS, 0)
    q.sample(FS, 3000)
    calls.length = 0
    q.sample(NO, 600_000)
    q.sample(NO, 629_999)
    expect(q.active).toBe(true)
    q.sample(NO, 630_000)
    expect(q.active).toBe(false)
    expect(q.reason).toBe('off')
    expect(calls).toEqual(['show(false)', 'loadModels', 'ended(627000)'])
    expect(logs[1]).toBe('[quiet] off after 10 min')
  })

  it('a listed game keeps quiet mode without fullscreen', () => {
    const { q, calls } = make()
    q.sample(GAME, 0)
    q.sample(GAME, 3000)
    expect(q.active).toBe(true)
    calls.length = 0
    for (let t = 4500; t <= 300_000; t += 1500) q.sample(GAME, t)
    expect(q.active).toBe(true)
    expect(calls).toEqual([])
  })

  it('manual mode', () => {
    const { q, calls, logs } = make()
    q.setManual(true, 1000)
    expect(q.active).toBe(true)
    expect(q.reason).toBe('manual')
    expect(q.manual).toBe(true)
    expect(calls).toEqual(['interrupt', 'hide', 'unloadModels'])
    expect(logs).toEqual(['[quiet] on (manual)'])
    for (let t = 2000; t <= 62_000; t += 2000) q.sample(NO, t)
    expect(q.active).toBe(true)
    calls.length = 0
    q.setManual(false, 70_000)
    expect(q.active).toBe(false)
    expect(q.manual).toBe(false)
    expect(calls).toEqual(['show(false)', 'loadModels', 'ended(69000)'])
  })

  it('turning manual off while fullscreen keeps quiet mode as auto', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    q.sample(FS, 1000)
    calls.length = 0
    q.setManual(false, 2000)
    expect(q.active).toBe(true)
    expect(q.reason).toBe('auto')
    expect(calls).toEqual([])
    // and then it exits by the usual auto rule
    q.sample(NO, 3000)
    q.sample(NO, 33_000)
    expect(q.active).toBe(false)
  })

  it('manual on while already active does not repeat the entry calls', () => {
    const { q, calls } = make()
    q.sample(FS, 0)
    q.sample(FS, 3000)
    calls.length = 0
    q.setManual(true, 4000)
    expect(q.reason).toBe('manual')
    expect(calls).toEqual([])
  })

  it('manual mode does not auto-exit', () => {
    const { q } = make()
    q.sample(FS, 0)
    q.sample(FS, 3000)
    q.setManual(true, 4000)
    q.sample(NO, 5000)
    q.sample(NO, 100_000)
    expect(q.active).toBe(true)
  })

  it('the hotkey peeks and she hides again when the renderer is idle', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    expect(q.hotkey(5000)).toBe(true)
    expect(q.peeking).toBe(true)
    expect(calls).toEqual(['show(true)', 'wake'])
    expect(q.hotkey(6000)).toBe(false)
    expect(calls).toEqual(['show(true)', 'wake'])
    calls.length = 0
    q.rendererIdle(10_000)
    expect(q.peeking).toBe(false)
    expect(calls).toEqual(['hide'])
    q.tick(129_999)
    expect(calls).toEqual(['hide'])
    q.tick(130_000)
    expect(calls).toEqual(['hide', 'unloadModels'])
    q.tick(200_000)
    expect(calls).toEqual(['hide', 'unloadModels'])
  })

  it('rendererIdle without a peek does nothing', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    q.rendererIdle(1000)
    expect(calls).toEqual([])
  })

  it('another peek cancels the pending unload', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    q.hotkey(1000)
    q.rendererIdle(2000)
    calls.length = 0
    expect(q.hotkey(50_000)).toBe(true)
    q.tick(200_000) // past the old unload deadline, but still peeking
    expect(calls).toEqual(['show(true)', 'wake', 'hide'])
    expect(calls).not.toContain('unloadModels')
  })

  it('a peek without an idle report ends after 2 minutes', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    q.hotkey(0)
    calls.length = 0
    q.tick(119_999)
    expect(calls).toEqual([])
    q.tick(120_000)
    expect(calls).toEqual(['hide'])
    expect(q.peeking).toBe(false)
    q.tick(240_000)
    expect(calls).toEqual(['hide', 'unloadModels'])
  })

  it('leaving quiet mode while peeking only restores the window', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    q.hotkey(1000)
    calls.length = 0
    q.setManual(false, 2000)
    expect(calls).toEqual(['show(false)', 'loadModels', 'ended(2000)'])
    expect(calls).not.toContain('hide')
    expect(q.peeking).toBe(false)
  })

  it('exit clears a pending unload', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    q.hotkey(1000)
    q.rendererIdle(2000)
    q.setManual(false, 3000)
    calls.length = 0
    q.tick(500_000)
    expect(calls).toEqual([])
  })

  it('the hotkey outside quiet mode does nothing', () => {
    const { q, calls } = make()
    expect(q.hotkey(1000)).toBe(false)
    expect(calls).toEqual([])
    expect(q.peeking).toBe(false)
  })

  it('manual off while inactive does nothing', () => {
    const { q, calls } = make()
    q.setManual(false, 1000)
    expect(calls).toEqual([])
  })

  it('showForNotice peeks without waking the models', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    expect(q.showForNotice(1000)).toBe(true)
    expect(calls).toEqual(['show(true)'])
    expect(q.peeking).toBe(true)
    expect(q.showForNotice(1500)).toBe(false)
    q.rendererIdle(5000)
    q.tick(5000 + PEEK_UNLOAD_MS + 1)
    expect(calls).toEqual(['show(true)', 'hide'])
  })

  it('showForNotice does nothing outside quiet mode', () => {
    const { q, calls } = make()
    expect(q.showForNotice(1000)).toBe(false)
    expect(calls).toEqual([])
  })

  it('the hotkey during a notice peek upgrades it to a normal peek', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    q.showForNotice(1000)
    expect(q.hotkey(50_000)).toBe(true)
    expect(calls).toEqual(['show(true)', 'wake'])
    q.tick(50_000 + PEEK_MAX_MS - 1)
    expect(q.peeking).toBe(true)
    q.rendererIdle(60_000)
    q.tick(60_000 + PEEK_UNLOAD_MS)
    expect(calls).toEqual(['show(true)', 'wake', 'hide', 'unloadModels'])
  })

  it('a notice peek ends at PEEK_MAX_MS without unloading', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    q.showForNotice(1000)
    q.tick(1000 + PEEK_MAX_MS)
    q.tick(1000 + PEEK_MAX_MS + PEEK_UNLOAD_MS + 1)
    expect(q.peeking).toBe(false)
    expect(calls).toEqual(['show(true)', 'hide'])
  })
  it('a notice peek keeps a pending model unload', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    q.hotkey(0)
    q.rendererIdle(10_000)
    q.showForNotice(60_000)
    q.rendererIdle(65_000)
    q.tick(10_000 + PEEK_UNLOAD_MS)
    expect(calls).toEqual(['show(true)', 'wake', 'hide', 'show(true)', 'hide', 'unloadModels'])
  })

  it('upgrading a notice peek cancels a pending unload like a normal hotkey peek', () => {
    const { q, calls } = make()
    q.setManual(true, 0)
    calls.length = 0
    q.hotkey(0)
    q.rendererIdle(10_000)
    q.showForNotice(60_000)
    expect(q.hotkey(70_000)).toBe(true)
    q.tick(10_000 + PEEK_UNLOAD_MS)
    expect(calls).not.toContain('unloadModels')
  })
})
