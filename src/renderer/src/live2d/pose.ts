import type { ArmPose, BodyAction, BodyIntent, EarPose, TailMode } from '../behavior/body-intent';
import {
  ActionTimer,
  LASH_PERIOD_S,
  SWAY_PERIOD_S,
  SWISH_PERIOD_S,
  WAG_PERIOD_S
} from '../behavior/body-motion';
import type { AttentionState } from '../scene/attention';

// Her body's own part of every frame: where she looks, ears, tail, mood and small actions.
// Numbers are the model's parameter units: degrees for angles and ears, shares of the range for the rest.
// ParamAngleX + turns the head to the picture's right, ParamAngleY - lowers it, ParamEyeBallX/Y + is right/up,
// ParamEarL/R + perks the ears and - spreads and lowers them, ParamHairTail + swings the tail right and down.
// Her head never looks up (the user's choice): only the eyes do.

export interface PoseFrame {
  /** Added to the idle values before the face and the gesture. */
  add: ReadonlyMap<string, number>;
  /** Added to ParamHairTail / ParamEndTail after physics. */
  tail: ReadonlyMap<string, number>;
}

type Values = Readonly<Record<string, number>>;

const LOOK_YAW = 20;
const LOOK_DOWN = 10;
const DOZE_DROP = 8;
const EYES_SIDE = 0.6;
const EYES_UP = 0.9;
const EYES_DOWN = 0.5;
/** Gaze, mood and actions together stay inside these. */
const YAW_LIMIT = 22;
const PITCH_MIN = -14;
const PITCH_MAX = 6;

const EARS: Record<EarPose, number> = { rest: 0, up: 10, forward: 12, back: -13, side: -6, droop: -11, soft: -8 };
const EAR_RATE_PER_S = 8;
const EAR_TWITCH = -12;
const EAR_LIMIT = 15;

/** Swing and period of the tail's wave per mode; limp has no wave, it hangs. */
const TAIL: Record<TailMode, { swing: number; periodS: number }> = {
  sway: { swing: 0.25, periodS: SWAY_PERIOD_S },
  wag: { swing: 0.5, periodS: WAG_PERIOD_S },
  lash: { swing: 0.75, periodS: LASH_PERIOD_S },
  swish: { swing: 0.4, periodS: SWISH_PERIOD_S },
  still: { swing: 0, periodS: 1 },
  limp: { swing: 0, periodS: 1 }
};
const TAIL_MODES = Object.keys(TAIL) as TailMode[];
const LIMP_HANG = 0.7;
const TAIL_RATE_PER_S = 6;
const TAIL_FLICK = 0.8;
/** The tip swings a little wider than the base and this share of a period later. */
const TIP_SWING = 1.1;
const TIP_LAG = 0.15;
const TIP_FLICK_RATE_PER_S = 12;

/** How she shows an arm pose: this model cannot cross, clasp or raise its arms. */
const MOOD: Record<ArmPose, Values> = {
  rest: {},
  crossed: { ParamShrug: 0.2 },
  clasped: { ParamAngleX: -7, ParamAngleY: -4, ParamEyeBallX: -0.4, ParamEyeBallY: -0.3, ParamShrug: 0.3 },
  droop: { ParamAngleY: -6, ParamShrug: -0.7, ParamBodyLift: -0.3 },
  guard: { ParamShrug: 0.7, ParamBodyLift: -0.2 }
};
const ARM_POSES = Object.keys(MOOD) as ArmPose[];
const MOOD_RATE_PER_S = 3;
const GUARD_RATE_PER_S = 12;

/** Small actions at full strength (shift and glance: toward +). */
const SHIFT: Values = { ParamHip: 0.7 };
const GLANCE: Values = { ParamAngleX: 12, ParamEyeBallX: 0.5 };
const STRETCH: Values = { ParamBodyLift: 0.8, ParamShrug: 0.8, ParamEarL: -8, ParamEarR: -8 };
const STRETCH_TAIL = -0.6;
const FLINCH: Values = { ParamBodyLift: -0.6, ParamShrug: 0.9, ParamAngleY: -5 };
/** The steepest a single flinch gets: poked again in the middle of one, she cannot drop back faster than this. */
const FLINCH_SLEW_PER_S = 17;

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const ease = (ratePerS: number, dt: number): number => 1 - Math.exp(-ratePerS * dt);

export class Live2dPose {
  private readonly add = new Map<string, number>();
  private readonly tail = new Map<string, number>();
  private timeS = 0;

  private ears = 0;
  private readonly twitch = { left: new ActionTimer('ear-twitch'), right: new ActionTimer('ear-twitch') };

  private readonly tailWeights = new Map<TailMode, number>(TAIL_MODES.map((m) => [m, 0]));
  private readonly flick = new ActionTimer('tail-flick');
  private flickSide = -1;
  private tipFlick = 0;

  private readonly moodWeights = new Map<ArmPose, number>(ARM_POSES.map((p) => [p, 0]));
  private readonly shift = new ActionTimer('shift');
  private shiftSide = -1;
  private readonly glance = new ActionTimer('glance');
  private glanceDir = 1;
  private readonly stretch = new ActionTimer('stretch');
  private readonly flinch = new ActionTimer('flinch');
  private flinchStrength = 0;
  private flinchLevel = 0;

  /** The returned maps are reused by the next call. */
  update(intent: BodyIntent, look: AttentionState, dtSec: number): PoseFrame {
    this.timeS += dtSec;
    for (const action of intent.actions) this.start(action);
    this.add.clear();

    this.put({
      ParamAngleX: LOOK_YAW * look.x,
      ParamAngleY: LOOK_DOWN * Math.min(0, look.y) - DOZE_DROP * look.drop,
      ParamEyeBallX: EYES_SIDE * look.x,
      ParamEyeBallY: look.y * (look.y > 0 ? EYES_UP : EYES_DOWN)
    });

    const moodK = ease(intent.arms === 'guard' ? GUARD_RATE_PER_S : MOOD_RATE_PER_S, dtSec);
    for (const [pose, w] of this.moodWeights) {
      const next = w + ((pose === intent.arms ? 1 : 0) - w) * moodK;
      this.moodWeights.set(pose, next);
      this.put(MOOD[pose], next);
    }

    this.ears += (EARS[intent.ears] - this.ears) * ease(EAR_RATE_PER_S, dtSec);
    this.put({
      ParamEarL: this.ears + EAR_TWITCH * this.twitch.left.step(dtSec),
      ParamEarR: this.ears + EAR_TWITCH * this.twitch.right.step(dtSec)
    });

    const stretch = this.stretch.step(dtSec);
    this.put(SHIFT, this.shiftSide * this.shift.step(dtSec));
    this.put(GLANCE, this.glanceDir * this.glance.step(dtSec));
    this.put(STRETCH, stretch);
    const flinchStep = FLINCH_SLEW_PER_S * dtSec;
    this.flinchLevel += clamp(this.flinchStrength * this.flinch.step(dtSec) - this.flinchLevel, -flinchStep, flinchStep);
    this.put(FLINCH, this.flinchLevel);

    this.limit('ParamAngleX', -YAW_LIMIT, YAW_LIMIT);
    this.limit('ParamAngleY', PITCH_MIN, PITCH_MAX);
    this.limit('ParamEarL', -EAR_LIMIT, EAR_LIMIT);
    this.limit('ParamEarR', -EAR_LIMIT, EAR_LIMIT);
    this.moveTail(intent.tail, stretch, dtSec);
    return { add: this.add, tail: this.tail };
  }

  private start(action: BodyAction): void {
    switch (action.kind) {
      case 'ear-twitch':
        return this.twitch[action.side].start();
      case 'tail-flick':
        this.flickSide = -this.flickSide;
        return this.flick.start();
      case 'shift':
        this.shiftSide = -this.shiftSide;
        return this.shift.start();
      case 'glance':
        this.glanceDir = action.dir;
        return this.glance.start();
      case 'stretch':
        return this.stretch.start();
      case 'flinch':
        this.flinchStrength = action.strength;
        return this.flinch.start();
    }
  }

  private moveTail(mode: TailMode, stretch: number, dtSec: number): void {
    const k = ease(TAIL_RATE_PER_S, dtSec);
    let base = STRETCH_TAIL * stretch;
    let tip = base;
    for (const [m, w] of this.tailWeights) {
      const next = w + ((m === mode ? 1 : 0) - w) * k;
      this.tailWeights.set(m, next);
      const { swing, periodS } = TAIL[m];
      const hang = m === 'limp' ? LIMP_HANG : 0;
      const phase = this.timeS / periodS;
      base += next * (hang + swing * Math.sin(2 * Math.PI * phase));
      tip += next * TIP_SWING * (hang + swing * Math.sin(2 * Math.PI * (phase - TIP_LAG)));
    }
    const flick = this.flickSide * TAIL_FLICK * this.flick.step(dtSec);
    this.tipFlick += (flick - this.tipFlick) * ease(TIP_FLICK_RATE_PER_S, dtSec);
    this.tail.set('ParamHairTail', clamp(base + flick, -1, 1));
    this.tail.set('ParamEndTail', clamp(tip + this.tipFlick, -1, 1));
  }

  private put(values: Values, k = 1): void {
    if (k === 0) return;
    for (const id of Object.keys(values)) this.add.set(id, (this.add.get(id) ?? 0) + values[id]! * k);
  }

  private limit(id: string, min: number, max: number): void {
    this.add.set(id, clamp(this.add.get(id) ?? 0, min, max));
  }
}
