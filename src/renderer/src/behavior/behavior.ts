import type { Emotion, TouchReport } from '../../../shared/types';
import { ACTION_MS, type BodyAction, type BodyIntent, type ScreenCircle } from './body-intent';
import { PetDetector, PokeDetector, type Where } from './gestures';
import { IdleScheduler } from './idle-scheduler';
import { armsFor, earsFor, tailFor } from './mood';

export interface PointerSample { clientX: number; clientY: number; screenX: number; screenY: number; buttons: number }
export interface BehaviorState {
  emotion: Emotion; listening: boolean; talking: boolean; dozing: boolean;
  /** Input open, listening or bubble on screen: touches get no words, so none are reported. */
  busy: boolean;
}
export interface BehaviorDeps { now(): number; random?: () => number; onTouch(t: TouchReport): void }

export const POKE_COUNT_WINDOW_MS = 60_000;
/** After a poke while dozing the eyes stay forced open until dozing ends, but never longer than this. */
export const POKE_WAKE_MAX_MS = 10_000;
export const PET_EYELIDS = 0.5, STRETCH_EYELIDS = 0.8;

export function pokeReaction(count: number): { face: Emotion; ms: number; strength: number } {
  if (count <= 1) return { face: 'surprised', ms: 1500, strength: 0.5 };
  if (count === 2) return { face: 'annoyed', ms: 2000, strength: 0.75 };
  return { face: 'annoyed', ms: 3000, strength: 1 };
}

function inside(p: PointerSample, head: ScreenCircle | null): boolean {
  return !!head && Math.hypot(p.clientX - head.x, p.clientY - head.y) <= head.r;
}

/** Turns mouse samples and her state into a per-frame BodyIntent; reports touches. Pure logic. */
export class Behavior {
  private readonly pet = new PetDetector();
  private readonly poke = new PokeDetector();
  private readonly idle: IdleScheduler;
  private pokeTimes: number[] = [];
  private reaction: { until: number; count: number } | null = null;
  private stretchUntil = 0;
  private wakeSince: number | null = null;

  constructor(private readonly deps: BehaviorDeps) {
    this.idle = new IdleScheduler(deps.random);
  }

  /** Every mouse move over the window (drag included). */
  pointerMove(p: PointerSample, head: ScreenCircle | null): void {
    this.poke.move(p.screenX, p.screenY);
    if (p.buttons === 0) this.pet.move(p.clientX, p.clientY, this.deps.now(), inside(p, head));
  }

  /** A left press on the model's opaque pixels. */
  pointerDown(p: PointerSample, head: ScreenCircle | null): void {
    const where: Where = inside(p, head) ? 'head' : 'body';
    this.poke.down(p.screenX, p.screenY, this.deps.now(), where);
  }

  pointerUp(p: PointerSample): void {
    this.poke.up(p.screenX, p.screenY, this.deps.now());
  }

  doubleClick(): void {
    this.poke.doubleClick();
  }

  update(dtMs: number, s: BehaviorState): BodyIntent {
    const now = this.deps.now();
    const actions: BodyAction[] = [];

    const poked = this.poke.update(now);
    if (poked) {
      this.pokeTimes = this.pokeTimes.filter((t) => now - t < POKE_COUNT_WINDOW_MS);
      this.pokeTimes.push(now);
      const count = this.pokeTimes.length;
      const r = pokeReaction(count);
      if (s.dozing) this.wakeSince = now;
      this.reaction = { until: now + r.ms, count };
      actions.push({ kind: 'flinch', strength: r.strength });
      if (!s.busy) this.deps.onTouch({ kind: 'poke', where: poked.where, count });
    }
    if (this.pet.update(now) === 'start' && !s.busy) this.deps.onTouch({ kind: 'pet' });

    if (this.reaction && now >= this.reaction.until) this.reaction = null;
    const reacting = this.reaction !== null;
    const petting = this.pet.petting;

    const small = this.idle.update(dtMs, { dozing: s.dozing, engaged: s.talking || s.listening || s.busy, reacting: reacting || petting });
    if (small) {
      actions.push(small);
      if (small.kind === 'stretch') this.stretchUntil = now + ACTION_MS.stretch;
    }

    if (!s.dozing) this.wakeSince = null;
    const wakeLatched = this.wakeSince !== null && now - this.wakeSince < POKE_WAKE_MAX_MS;

    const mood = { emotion: s.emotion, listening: s.listening, dozing: s.dozing, petting, poked: reacting, angry: (this.reaction?.count ?? 0) >= 2 };
    let face: Emotion | null = null;
    if (this.reaction) face = pokeReaction(this.reaction.count).face;
    else if (petting) face = s.dozing ? 'happy' : 'embarrassed';

    return {
      ears: earsFor(mood),
      tail: tailFor(mood),
      arms: armsFor(mood),
      actions,
      face,
      eyelids: petting ? PET_EYELIDS : now < this.stretchUntil ? STRETCH_EYELIDS : 0,
      eyesOpen: s.dozing && (reacting || wakeLatched),
    };
  }
}
