import { describe, expect, it, vi } from 'vitest';
import { lookAtScreenTool } from './screen';
import type { ForegroundInfo } from '../events/fullscreen';

const ctx = { signal: new AbortController().signal, now: () => 0 };
const fg = (app: string, title: string): ForegroundInfo => ({
  app,
  title,
  pid: 1,
  className: 'X',
  bounds: { x: 0, y: 0, width: 100, height: 100 },
  monitor: { x: 0, y: 0, width: 100, height: 100 },
});
const rules = { apps: ['keepass.exe'], titleWords: ['InPrivate'] };

function make(foreground: ForegroundInfo | null, shot: string | null) {
  const capture = vi.fn(async () => shot);
  const tool = lookAtScreenTool({ foreground: () => foreground, rules: () => rules, capture });
  return { tool, capture };
}

describe('look_at_screen', () => {
  it('refuses when a private window is in front (by title)', async () => {
    const { tool, capture } = make(fg('msedge.exe', 'Bank - InPrivate'), 'AAAA');
    const r = await tool.run({ question: 'what is this?' }, ctx);
    expect(r.ok).toBe(false);
    expect(r.followUp).toBe(true);
    expect(r.image).toBeUndefined();
    expect(capture).not.toHaveBeenCalled();
  });

  it('refuses when an ignored app is in front', async () => {
    const { tool, capture } = make(fg('KeePass.exe', 'Database'), 'AAAA');
    const r = await tool.run({ question: 'q' }, ctx);
    expect(r.ok).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it('attaches the screenshot', async () => {
    const { tool, capture } = make(fg('code.exe', 'main.ts'), 'AAAA');
    const r = await tool.run({ question: 'what is open?' }, ctx);
    expect(r).toEqual({ ok: true, text: 'Screenshot attached. Question: what is open?', image: 'AAAA', followUp: true });
    expect(capture).toHaveBeenCalledOnce();
  });

  it('allows the screenshot when there is no foreground probe', async () => {
    const { tool } = make(null, 'AAAA');
    expect((await tool.run({ question: 'q' }, ctx)).image).toBe('AAAA');
  });

  it('a failed capture is honest', async () => {
    const { tool } = make(fg('code.exe', 'x'), null);
    const r = await tool.run({ question: 'q' }, ctx);
    expect(r).toEqual({ ok: false, text: "I couldn't see the screen.", followUp: true });
  });
});
