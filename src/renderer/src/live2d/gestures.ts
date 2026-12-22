/** The gestures of the drawn body that stand in for the 3D body's arm poses. One plays at a time. */
export type GestureId = 'wave' | 'think' | 'sulk' | 'puff';

export interface GestureSpec {
  /** File in the model folder. */
  file: string;
  /** Uses an arm: the hand drawing changes inside it, so it always plays to the end and is never cut. */
  arm: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  /** While she is still thinking, time goes back and forth inside this span. */
  hold?: readonly [number, number];
}

const FADE = { fadeInSec: 0.2, fadeOutSec: 0.25 };

export const GESTURES: Record<GestureId, GestureSpec> = {
  wave: { file: 'motions/wave_gesture.motion3.json', arm: true, ...FADE },
  // Between these seconds the arm does not move at all; the head and the eyes do, a little.
  think: { file: 'motions/think.motion3.json', arm: true, ...FADE, hold: [1.4, 1.75] },
  sulk: { file: 'motions/custom_sulk.motion3.json', arm: false, ...FADE },
  puff: { file: 'motions/custom_cheek_puff.motion3.json', arm: false, ...FADE }
};

/** Arm and hand parameters: they start and end in the rest pose, so they always play at full weight. */
export const ARM_PARAM = /^Param(Arm|Elbow|Wrist|Depth|Foreshorten|Upper|Sign|Grip|HandTurn|Curl|Fan)/;

/** An answer that comes sooner than this raises no hand. */
const THINK_DELAY_S = 0.6;
const HOLD_SPEED = 0.25;
/** Sulking more often than this would get on the user's nerves. */
const CROSSED_GAP_S = 8;
/** A hello that found no free moment for this long is forgotten. */
const GREET_WAIT_S = 3;

export interface GestureInput {
  /** She is annoyed: the 3D body crosses its arms here. */
  crossed: boolean;
  /** "…" is on screen. */
  thinking: boolean;
  dozing: boolean;
  /** True for one frame when she says hello. */
  greet: boolean;
}

/** `weight` is for everything but the arm in the gesture: head, gaze, face, body. */
export interface PlayingGesture {
  id: GestureId;
  timeSec: number;
  weight: number;
}

/** Decides which gesture plays and where in it she is. */
export class Gestures {
  private playing: { id: GestureId; time: number; direction: 1 | -1 } | null = null;
  private wasCrossed = false;
  /** She got annoyed and has not shown it yet: a hand is still busy. */
  private angered = false;
  private sinceSulkS = Infinity;
  private nextSulk: 'sulk' | 'puff' = 'sulk';
  private thinkingS = 0;
  /** This wait for an answer already had its gesture. */
  private thought = false;
  private greetLeftS = 0;

  constructor(private readonly durations: Readonly<Record<GestureId, number>>) {}

  update(input: GestureInput, dtSec: number): PlayingGesture | null {
    this.sinceSulkS += dtSec;
    if (!input.crossed) this.angered = false;
    else if (!this.wasCrossed) this.angered = this.sinceSulkS >= CROSSED_GAP_S;
    this.wasCrossed = input.crossed;
    this.greetLeftS = input.greet ? GREET_WAIT_S : this.greetLeftS - dtSec;
    this.thinkingS = input.thinking ? this.thinkingS + dtSec : 0;
    if (!input.thinking) this.thought = false;

    if (this.playing) this.advance(input.thinking, dtSec);
    if (!this.playing && !input.dozing) {
      const id = this.choose();
      if (id) this.playing = { id, time: 0, direction: 1 };
    }
    return this.playing && { id: this.playing.id, timeSec: this.playing.time, weight: this.weight() };
  }

  private choose(): GestureId | null {
    if (this.greetLeftS > 0) {
      this.greetLeftS = 0;
      return 'wave';
    }
    if (this.angered) {
      this.angered = false;
      const id = this.nextSulk;
      this.nextSulk = id === 'sulk' ? 'puff' : 'sulk';
      this.sinceSulkS = 0;
      return id;
    }
    if (this.thinkingS > THINK_DELAY_S && !this.thought) {
      this.thought = true;
      return 'think';
    }
    return null;
  }

  private advance(thinking: boolean, dtSec: number): void {
    const p = this.playing!;
    const { hold } = GESTURES[p.id];
    if (hold && thinking && p.time >= hold[0] && p.time <= hold[1]) {
      p.time += p.direction * HOLD_SPEED * dtSec;
      if (p.time > hold[1]) {
        p.time = 2 * hold[1] - p.time;
        p.direction = -1;
      } else if (p.time < hold[0]) {
        p.time = 2 * hold[0] - p.time;
        p.direction = 1;
      }
      return;
    }
    p.time += dtSec;
    if (p.time >= this.durations[p.id]) this.playing = null;
  }

  private weight(): number {
    const { id, time } = this.playing!;
    const { fadeInSec, fadeOutSec } = GESTURES[id];
    return Math.min(1, time / fadeInSec, (this.durations[id] - time) / fadeOutSec);
  }
}
