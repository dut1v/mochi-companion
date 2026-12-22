import type { AvatarFrame } from '../avatar/avatar';
import { Attention } from '../scene/attention';
import { FACE_OF, FaceMixer, type FacePreset } from './face';
import { ARM_PARAM, Gestures, type GestureId } from './gestures';
import type { MotionClip } from './motion-clip';
import { EYE_LEVEL_NDC } from './placement';
import { Live2dPose } from './pose';

export interface ParamRange {
  min: number;
  max: number;
  def: number;
}

/** Everything the drawn body needs from the model's files besides the picture itself. */
export interface MochiRig {
  params: ReadonlyMap<string, ParamRange>;
  /** Parameters physics writes: motions never set them. */
  physicsOutputs: ReadonlySet<string>;
  clips: Readonly<Record<'idle' | 'talk' | GestureId, MotionClip>>;
  faces: Readonly<Record<string, FacePreset>>;
}

export interface MixedFrame {
  values: ReadonlyMap<string, number>;
  /** Added to ParamHairTail / ParamEndTail after physics. */
  tail: ReadonlyMap<string, number>;
}

/** How far a sleepy face closes the eyes. */
export const SLEEPY_EYELIDS = 0.35;

const EYES = ['ParamEyeLOpen', 'ParamEyeROpen'] as const;
const MOUTH = 'ParamMouthOpenY';
/** The change between the quiet and the talking idle loop, 1/s. */
const TALK_RATE_PER_S = 2;

/**
 * Builds every frame anew from the model's rest pose, so nothing piles up:
 * idle loop -> gaze, mood and small actions -> face -> gesture -> eyelids and mouth.
 */
export class FrameMixer {
  private readonly values = new Map<string, number>();
  private readonly pose = new Live2dPose();
  private readonly faces: FaceMixer;
  private readonly gestures: Gestures;
  /** What the idle loops may set: blinking, the mouth and the hair are not theirs. */
  private readonly loopIds: string[];
  private readonly gestureIds = new Map<GestureId, string[]>();
  private timeS = 0;
  private talk = 0;

  constructor(
    private readonly rig: MochiRig,
    private readonly attention = new Attention()
  ) {
    const { clips } = rig;
    this.faces = new FaceMixer(rig.faces);
    const ours = (id: string) =>
      rig.params.has(id) && !rig.physicsOutputs.has(id) && id !== MOUTH && !EYES.some((eye) => eye === id);
    this.loopIds = [...new Set([...clips.idle.ids, ...clips.talk.ids])].filter(ours);
    for (const id of ['wave', 'think', 'sulk', 'puff'] as const) this.gestureIds.set(id, clips[id].ids.filter(ours));
    this.gestures = new Gestures({
      wave: clips.wave.durationSec,
      think: clips.think.durationSec,
      sulk: clips.sulk.durationSec,
      puff: clips.puff.durationSec
    });
  }

  /** The returned maps are reused by the next call. */
  next(frame: AvatarFrame, dtSec: number): MixedFrame {
    const { intent, cursorNdc } = frame;
    const { clips, params } = this.rig;
    const values = this.values;
    this.timeS += dtSec;

    for (const [id, p] of params) values.set(id, p.def);

    this.talk += ((frame.talking && !frame.thinking ? 1 : 0) - this.talk) * (1 - Math.exp(-TALK_RATE_PER_S * dtSec));
    const idleAt = this.timeS % clips.idle.durationSec;
    const talkAt = this.timeS % clips.talk.durationSec;
    for (const id of this.loopIds) {
      const idle = clips.idle.value(id, idleAt) ?? params.get(id)!.def;
      const talk = clips.talk.value(id, talkAt) ?? params.get(id)!.def;
      values.set(id, idle + (talk - idle) * this.talk);
    }

    const look = this.attention.update(dtSec, {
      cursorNdc: cursorNdc && { x: cursorNdc.x, y: cursorNdc.y - EYE_LEVEL_NDC },
      minClosed: Math.max(intent.eyelids, frame.emotion === 'sleepy' ? SLEEPY_EYELIDS : 0),
      forceOpen: intent.eyesOpen,
      dozing: frame.dozing
    });
    const { add, tail } = this.pose.update(intent, look, dtSec);
    for (const [id, v] of add) if (values.has(id)) values.set(id, values.get(id)! + v);

    this.faces.update(FACE_OF[frame.emotion], dtSec);
    this.faces.apply(values);

    const gesture = this.gestures.update(
      { crossed: intent.arms === 'crossed', thinking: frame.thinking, dozing: frame.dozing, greet: frame.greet },
      dtSec
    );
    if (gesture) {
      const clip = clips[gesture.id];
      for (const id of this.gestureIds.get(gesture.id)!) {
        const base = values.get(id)!;
        const weight = ARM_PARAM.test(id) ? 1 : gesture.weight;
        values.set(id, base + weight * (clip.value(id, gesture.timeSec)! - base));
      }
    }

    // A gesture may close an eye (a wink); blinking and dozing only ever close them further.
    for (const eye of EYES) {
      const wink = gesture ? 1 + gesture.weight * ((clips[gesture.id].value(eye, gesture.timeSec) ?? 1) - 1) : 1;
      values.set(eye, wink * (1 - look.closed));
    }
    values.set(MOUTH, frame.mouth);

    for (const [id, v] of values) {
      const p = params.get(id);
      if (!p) values.delete(id);
      else if (v < p.min || v > p.max) values.set(id, Math.max(p.min, Math.min(p.max, v)));
    }
    return { values, tail };
  }
}
