import { describe, expect, it } from 'vitest';
import { Behavior, POKE_WAKE_MAX_MS, pokeReaction, type BehaviorState, type PointerSample } from './behavior';
import type { TouchReport } from '../../../shared/types';

const awake: BehaviorState = { emotion: 'neutral', listening: false, talking: false, dozing: false, busy: false };
const at = (x: number, y: number, buttons = 0): PointerSample => ({ clientX: x, clientY: y, screenX: x + 1000, screenY: y + 500, buttons });
const head = { x: 200, y: 100, r: 40 };

function setup(random: () => number = () => 0.999) {
  const clock = { t: 0 };
  const reports: TouchReport[] = [];
  const b = new Behavior({ now: () => clock.t, random, onTouch: (r) => reports.push(r) });
  return { b, clock, reports };
}
function poke(b: Behavior, clock: { t: number }, where: 'head' | 'body'): void {
  const p = where === 'head' ? at(200, 100, 1) : at(200, 400, 1);
  b.pointerDown(p, head);
  clock.t += 100;
  b.pointerUp({ ...p, buttons: 0 });
  clock.t += 500;
}
function stroke(b: Behavior, clock: { t: number }, s: BehaviorState = awake): void {
  [200, 215, 185, 215, 185].forEach((x, i) => {
    if (i > 0) { clock.t += 250; b.update(250, s); }
    b.pointerMove(at(x, 100), head);
  });
}

describe('pokeReaction', () => {
  it('escalates', () => {
    expect(pokeReaction(1)).toEqual({ face: 'surprised', ms: 1500, strength: 0.5 });
    expect(pokeReaction(2)).toEqual({ face: 'annoyed', ms: 2000, strength: 0.75 });
    expect(pokeReaction(3)).toEqual({ face: 'annoyed', ms: 3000, strength: 1 });
    expect(pokeReaction(9)).toEqual({ face: 'annoyed', ms: 3000, strength: 1 });
  });
});

describe('Behavior', () => {
  it('a poke flinches, shows a surprised face and reports it', () => {
    const { b, clock, reports } = setup();
    poke(b, clock, 'body');
    const i = b.update(600, awake);
    expect(i.actions).toContainEqual({ kind: 'flinch', strength: 0.5 });
    expect(i.face).toBe('surprised');
    expect(i.ears).toBe('back');
    expect(i.tail).toBe('lash');
    expect(i.arms).toBe('guard');
    expect(reports).toEqual([{ kind: 'poke', where: 'body', count: 1 }]);
    expect(b.update(16, awake).actions).toEqual([]);
  });

  it('the third poke within a minute is angrier; after a minute it counts from one', () => {
    const { b, clock, reports } = setup();
    for (let n = 0; n < 3; n++) {
      poke(b, clock, 'body');
      b.update(600, awake);
      if (n < 2) { clock.t += 5000; b.update(5000, awake); }
    }
    const i = b.update(0, awake);
    expect(reports[2]).toEqual({ kind: 'poke', where: 'body', count: 3 });
    expect(i.face).toBe('annoyed');
    expect(i.arms).toBe('crossed');
    clock.t += 61_000;
    b.update(61_000, awake);
    poke(b, clock, 'body');
    const j = b.update(600, awake);
    expect(j.actions).toContainEqual({ kind: 'flinch', strength: 0.5 });
    expect(reports[3]).toEqual({ kind: 'poke', where: 'body', count: 1 });
    expect(j.face).toBe('surprised');
    expect(j.arms).toBe('guard');
  });

  it('the third poke flinches at full strength', () => {
    const { b, clock } = setup();
    let i = b.update(0, awake);
    for (let n = 0; n < 3; n++) { poke(b, clock, 'head'); i = b.update(600, awake); clock.t += 5000; b.update(5000, awake); }
    expect(i.actions).toContainEqual({ kind: 'flinch', strength: 1 });
  });

  it('the face returns to the chat after the reaction', () => {
    const { b, clock } = setup();
    poke(b, clock, 'body');
    b.update(600, awake);
    clock.t += 1499;
    expect(b.update(1499, awake).face).toBe('surprised');
    clock.t += 1;
    const i = b.update(1, awake);
    expect(i.face).toBeNull();
    expect(i.ears).toBe('rest');
    expect(i.arms).toBe('rest');
  });

  it('petting softens the eyes and face and reports once per session', () => {
    const { b, clock, reports } = setup();
    stroke(b, clock);
    const i = b.update(0, awake);
    expect(i.face).toBe('embarrassed');
    expect(i.eyelids).toBe(0.5);
    expect(i.ears).toBe('soft');
    expect(i.tail).toBe('swish');
    expect(i.arms).toBe('clasped');
    stroke(b, clock);
    b.update(0, awake);
    expect(reports).toEqual([{ kind: 'pet' }]);
  });

  it('the reply emotion poses the arms when nothing else does', () => {
    const { b } = setup();
    expect(b.update(16, { ...awake, emotion: 'annoyed' }).arms).toBe('crossed');
    expect(b.update(16, { ...awake, emotion: 'sad' }).arms).toBe('droop');
  });

  it('petting while dozing smiles; a poke while dozing opens the eyes', () => {
    const dozing = { ...awake, dozing: true };
    const a = setup();
    stroke(a.b, a.clock, dozing);
    expect(a.b.update(0, dozing).face).toBe('happy');
    const { b, clock } = setup();
    expect(b.update(16, dozing).eyesOpen).toBe(false);
    poke(b, clock, 'body');
    expect(b.update(600, dozing).eyesOpen).toBe(true);
  });

  it('a poke while dozing keeps the eyes forced open after the reaction while dozing stays on', () => {
    const dozing = { ...awake, dozing: true };
    const { b, clock } = setup();
    poke(b, clock, 'body');
    expect(b.update(600, dozing).eyesOpen).toBe(true);
    clock.t += 1500; // the 1.5 s reaction is over
    expect(b.update(1500, dozing).eyesOpen).toBe(true);
    clock.t += 3000;
    expect(b.update(3000, dozing).eyesOpen).toBe(true);
  });

  it('the forced-open latch releases when dozing ends', () => {
    const dozing = { ...awake, dozing: true };
    const { b, clock } = setup();
    poke(b, clock, 'body');
    b.update(600, dozing);
    clock.t += 2000;
    expect(b.update(2000, dozing).eyesOpen).toBe(true);
    expect(b.update(16, awake).eyesOpen).toBe(false);
    clock.t += 16;
    expect(b.update(16, dozing).eyesOpen).toBe(false); // dozing again later: no stale latch
  });

  it('the forced-open latch releases at POKE_WAKE_MAX_MS', () => {
    const dozing = { ...awake, dozing: true };
    const { b, clock } = setup();
    poke(b, clock, 'body'); // poked 500 ms before the first update
    b.update(0, dozing);
    clock.t += POKE_WAKE_MAX_MS - 1000;
    expect(b.update(0, dozing).eyesOpen).toBe(true);
    clock.t += 1000;
    expect(b.update(0, dozing).eyesOpen).toBe(false);
  });

  it('a poke while awake does not latch anything', () => {
    const { b, clock } = setup();
    poke(b, clock, 'body');
    b.update(600, awake);
    clock.t += 2000;
    expect(b.update(2000, { ...awake, dozing: true }).eyesOpen).toBe(false);
  });

  it('no idle stretch while busy (typing to her), even when the timer is due', () => {
    const seq = [0.999, 0];
    const { b, clock } = setup(() => seq.shift() ?? 0.999);
    clock.t += 600_000;
    expect(b.update(600_000, { ...awake, busy: true }).actions.some((a) => a.kind === 'stretch')).toBe(false);
  });

  it('no touch reports while she is busy, but the body still reacts', () => {
    const busy = { ...awake, busy: true };
    const { b, clock, reports } = setup();
    poke(b, clock, 'head');
    const i = b.update(600, busy);
    expect(i.actions).toContainEqual({ kind: 'flinch', strength: 0.5 });
    expect(i.face).toBe('surprised');
    clock.t += 5000;
    b.update(5000, busy);
    stroke(b, clock, busy);
    expect(b.update(0, busy).face).toBe('embarrassed');
    expect(reports).toEqual([]);
  });

  it('a poke counted while busy still counts toward the series', () => {
    const { b, clock, reports } = setup();
    poke(b, clock, 'body');
    b.update(600, { ...awake, busy: true });
    clock.t += 5000;
    b.update(5000, awake);
    poke(b, clock, 'body');
    b.update(600, awake);
    expect(reports).toEqual([{ kind: 'poke', where: 'body', count: 2 }]);
  });

  it('a double click is not a poke, and dragging is not a poke', () => {
    const { b, clock, reports } = setup();
    const p = at(200, 400, 1);
    b.pointerDown(p, head); clock.t += 80; b.pointerUp({ ...p, buttons: 0 });
    b.pointerDown(p, head); b.doubleClick(); clock.t += 80; b.pointerUp({ ...p, buttons: 0 });
    clock.t += 1000;
    expect(b.update(1000, awake).actions).toEqual([]);
    b.pointerDown(p, head);
    b.pointerMove({ ...p, screenX: p.screenX + 50 }, head);
    clock.t += 100; b.pointerUp({ ...p, screenX: p.screenX + 50, buttons: 0 });
    clock.t += 1000;
    expect(b.update(1000, awake).actions).toEqual([]);
    expect(reports).toEqual([]);
  });

  it('listening perks the ears', () => {
    const { b } = setup();
    expect(b.update(16, { ...awake, listening: true }).ears).toBe('forward');
  });

  it('idle actions pass through, and a stretch half-closes her eyes', () => {
    const seq = [0.999, 0];
    const { b, clock } = setup(() => seq.shift() ?? 0.999);
    clock.t += 600_000;
    const i = b.update(600_000, awake);
    expect(i.actions).toEqual([{ kind: 'stretch' }]);
    expect(i.eyelids).toBe(0.8);
    clock.t += 2999;
    expect(b.update(2999, awake).eyelids).toBe(0.8);
    clock.t += 1;
    expect(b.update(1, awake).eyelids).toBe(0);
  });
});
