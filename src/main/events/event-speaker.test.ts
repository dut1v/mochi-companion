import { describe, it, expect, vi } from 'vitest';
import { EventSpeaker } from './event-speaker';
import { LinePicker } from './event-lines';

const mk = (opts: { loaded: boolean | Error; canStart?: () => boolean; start?: number; lines?: ConstructorParameters<typeof LinePicker>[0] }) => {
  const startEvent = vi.fn().mockReturnValue(opts.start ?? 1);
  const log = vi.fn();
  const modelLoaded = vi.fn(async () => {
    if (opts.loaded instanceof Error) throw opts.loaded;
    return opts.loaded;
  });
  const lines = opts.lines ?? { back: [{ emotion: 'sleepy' as const, text: 'Oh. Hi.' }] };
  const speaker = new EventSpeaker({ runner: { startEvent }, modelLoaded, picker: new LinePicker(lines, () => 0), log, canStart: opts.canStart });
  return { speaker, startEvent, log };
};
const back = { kind: 'back' as const, awayMs: 1_230_000 };
const note = 'The user came back to the computer after 21 minutes away.';

describe('EventSpeaker', () => {
  it('speaks with the model when it is loaded', async () => {
    const { speaker, startEvent } = mk({ loaded: true });
    expect(await speaker.speak(back)).toBe(true);
    expect(startEvent).toHaveBeenCalledWith({ note, greet: true });
  });
  it('uses a canned line when the model is not loaded', async () => {
    const { speaker, startEvent } = mk({ loaded: false });
    expect(await speaker.speak(back)).toBe(true);
    expect(startEvent).toHaveBeenCalledWith({ note, line: { emotion: 'sleepy', text: 'Oh. Hi.' }, greet: true });
  });
  it('uses a canned line when the check fails', async () => {
    const { speaker, startEvent } = mk({ loaded: new Error('down') });
    expect(await speaker.speak(back)).toBe(true);
    expect(startEvent).toHaveBeenCalledWith({ note, line: { emotion: 'sleepy', text: 'Oh. Hi.' }, greet: true });
  });
  it('only hellos are marked as greetings', async () => {
    const { speaker, startEvent } = mk({ loaded: true });
    await speaker.speak({ kind: 'first-today' });
    await speaker.speak({ kind: 'late-night' });
    expect(startEvent.mock.calls[0]![0]).toMatchObject({ greet: true });
    expect(startEvent.mock.calls[1]![0]).not.toHaveProperty('greet');
  });
  it('no line, no turn', async () => {
    const { speaker, startEvent, log } = mk({ loaded: false });
    expect(await speaker.speak({ kind: 'late-night' })).toBe(false);
    expect(startEvent).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('[events] no canned line for late-night');
  });
  it('quiet mode that begins while waiting for ps drops the line', async () => {
    let ok = true;
    const { speaker, startEvent, log } = mk({ loaded: true, canStart: () => ok });
    ok = false;
    expect(await speaker.speak(back)).toBe(false);
    expect(startEvent).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('[events] line dropped: quiet');
    const canned = mk({ loaded: false, canStart: () => false });
    expect(await canned.speaker.speak(back)).toBe(false);
    expect(canned.startEvent).not.toHaveBeenCalled();
  });
  it('starts when canStart allows it', async () => {
    const { speaker, startEvent } = mk({ loaded: true, canStart: () => true });
    expect(await speaker.speak(back)).toBe(true);
    expect(startEvent).toHaveBeenCalled();
  });
  it('false when the runner refuses', async () => {
    expect(await mk({ loaded: true, start: 0 }).speaker.speak(back)).toBe(false);
    expect(await mk({ loaded: false, start: 0 }).speaker.speak(back)).toBe(false);
  });
});
