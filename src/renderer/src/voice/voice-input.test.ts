import { describe, expect, it, vi } from 'vitest';
import { NOTICE_HEARD_NOTHING, NOTICE_MIC } from '../../../shared/notices';
import { VoiceInput, type Recorder, type Recording } from './voice-input';

const rec: Recording = { audio: new Uint8Array([1, 2, 3]), speechEndAt: 42 };

function setup(opts: { startFails?: boolean; stopResult?: Recording | null } = {}) {
  let onEnd: ((r: 'speech-end' | 'no-speech') => void) | null = null;
  const recorder: Recorder = {
    start: vi.fn(async (cb) => {
      onEnd = cb;
      if (opts.startFails) throw new Error('denied');
    }),
    stop: vi.fn(async () => (opts.stopResult === undefined ? rec : opts.stopResult)),
    cancel: vi.fn()
  };
  let clock = 1000;
  const deps = {
    recorder,
    beforeListen: vi.fn(),
    submit: vi.fn(),
    notice: vi.fn(),
    onListening: vi.fn(),
    now: () => clock
  };
  const input = new VoiceInput(deps);
  return { input, deps, recorder, advance: (ms: number) => (clock += ms), end: (r: 'speech-end' | 'no-speech') => onEnd?.(r) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('VoiceInput', () => {
  it('first toggle listens', async () => {
    const s = setup();
    await s.input.toggle();
    expect(s.deps.beforeListen).toHaveBeenCalled();
    expect(s.recorder.start).toHaveBeenCalled();
    expect(s.deps.onListening).toHaveBeenCalledWith(true);
    expect(s.input.state).toBe('listening');
  });

  it('mic failure shows a notice', async () => {
    const s = setup({ startFails: true });
    await s.input.toggle();
    expect(s.deps.notice).toHaveBeenCalledWith(NOTICE_MIC);
    expect(s.deps.onListening).toHaveBeenCalledWith(false);
    expect(s.input.state).toBe('idle');
  });

  it('second toggle stops and submits', async () => {
    const s = setup();
    await s.input.toggle();
    s.advance(1000);
    await s.input.toggle();
    expect(s.deps.submit).toHaveBeenCalledWith(rec);
    expect(s.deps.onListening).toHaveBeenLastCalledWith(false);
    expect(s.input.state).toBe('idle');
  });

  it('speech-end from the VAD submits', async () => {
    const s = setup();
    await s.input.toggle();
    s.end('speech-end');
    await flush();
    expect(s.recorder.stop).toHaveBeenCalled();
    expect(s.deps.submit).toHaveBeenCalledWith(rec);
    expect(s.input.state).toBe('idle');
  });

  it('cancel drops a recording without submit or notice', async () => {
    const s = setup();
    await s.input.toggle();
    s.input.cancel();
    expect(s.recorder.cancel).toHaveBeenCalled();
    expect(s.deps.onListening).toHaveBeenLastCalledWith(false);
    expect(s.input.state).toBe('idle');
    expect(s.deps.submit).not.toHaveBeenCalled();
    expect(s.deps.notice).not.toHaveBeenCalled();
  });

  it('cancel while the recorder is still starting stops it and never shows listening', async () => {
    const s = setup();
    let release!: () => void;
    (s.recorder.start as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise<void>((r) => (release = r))
    );
    const p = s.input.toggle();
    expect(s.input.state).toBe('starting');
    s.input.cancel();
    expect(s.input.state).toBe('idle');
    (s.recorder.cancel as ReturnType<typeof vi.fn>).mockClear();
    (s.deps.onListening as ReturnType<typeof vi.fn>).mockClear();
    release();
    await p;
    expect(s.recorder.cancel).toHaveBeenCalledTimes(1);
    expect(s.deps.onListening).not.toHaveBeenCalledWith(true);
    expect(s.input.state).toBe('idle');
    expect(s.deps.notice).not.toHaveBeenCalled();
  });

  it('cancel while stopping does not submit and shows no notice', async () => {
    const s = setup();
    await s.input.toggle();
    let release!: (r: Recording | null) => void;
    (s.recorder.stop as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise<Recording | null>((r) => (release = r))
    );
    s.advance(1000);
    const p = s.input.toggle();
    expect(s.input.state).toBe('stopping');
    s.input.cancel();
    release(rec);
    await p;
    expect(s.deps.submit).not.toHaveBeenCalled();
    expect(s.deps.notice).not.toHaveBeenCalled();
    expect(s.deps.onListening).toHaveBeenLastCalledWith(false);
    expect(s.input.state).toBe('idle');
    // a later recording submits again
    (s.recorder.stop as ReturnType<typeof vi.fn>).mockResolvedValue(rec);
    s.advance(1000);
    await s.input.toggle();
    s.advance(1000);
    await s.input.toggle();
    expect(s.deps.submit).toHaveBeenCalledWith(rec);
  });

  it('cancel while idle does nothing', () => {
    const s = setup();
    s.input.cancel();
    expect(s.recorder.cancel).not.toHaveBeenCalled();
    expect(s.deps.onListening).not.toHaveBeenCalled();
  });

  it('no-speech cancels quietly', async () => {
    const s = setup();
    await s.input.toggle();
    s.end('no-speech');
    expect(s.recorder.cancel).toHaveBeenCalled();
    expect(s.deps.onListening).toHaveBeenLastCalledWith(false);
    expect(s.deps.submit).not.toHaveBeenCalled();
    expect(s.deps.notice).toHaveBeenCalledTimes(1);
    expect(s.deps.notice).toHaveBeenCalledWith(NOTICE_HEARD_NOTHING);
    expect(s.input.state).toBe('idle');
  });

  it('null recording is not submitted', async () => {
    const s = setup({ stopResult: null });
    await s.input.toggle();
    s.advance(1000);
    await s.input.toggle();
    expect(s.deps.submit).not.toHaveBeenCalled();
    expect(s.deps.notice).toHaveBeenCalledTimes(1);
    expect(s.deps.notice).toHaveBeenCalledWith(NOTICE_HEARD_NOTHING);
    expect(s.input.state).toBe('idle');
  });

  it('a rejecting stop() ends idle with a notice and listening works again', async () => {
    const s = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    (s.recorder.stop as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    await s.input.toggle();
    s.advance(1000);
    await s.input.toggle();
    expect(s.deps.notice).toHaveBeenCalledWith(NOTICE_MIC);
    expect(s.deps.onListening).toHaveBeenLastCalledWith(false);
    expect(s.deps.submit).not.toHaveBeenCalled();
    expect(s.input.state).toBe('idle');
    expect(err).toHaveBeenCalled();
    err.mockRestore();
    s.advance(1000);
    await s.input.toggle();
    expect(s.input.state).toBe('listening');
  });

  it('a press while stopping is ignored', async () => {
    const s = setup();
    let release!: (r: Recording | null) => void;
    (s.recorder.stop as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise((r) => (release = r)));
    await s.input.toggle();
    s.advance(1000);
    const second = s.input.toggle();
    expect(s.input.state).toBe('stopping');
    s.advance(1000);
    await s.input.toggle();
    expect(s.recorder.stop).toHaveBeenCalledTimes(1);
    release(rec);
    await second;
    expect(s.deps.submit).toHaveBeenCalledTimes(1);
    expect(s.input.state).toBe('idle');
  });

  it('toggles within 300 ms are ignored', async () => {
    const s = setup();
    await s.input.toggle();
    s.advance(200);
    await s.input.toggle();
    expect(s.input.state).toBe('listening');
    expect(s.recorder.stop).not.toHaveBeenCalled();
  });

  it('toggles while starting are ignored', async () => {
    const s = setup();
    const first = s.input.toggle();
    s.advance(1000);
    await s.input.toggle();
    await first;
    expect(s.recorder.start).toHaveBeenCalledTimes(1);
    expect(s.input.state).toBe('listening');
  });
});
