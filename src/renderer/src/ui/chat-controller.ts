import type { Emotion, Notice, Point, ReplyEvent, VoiceConfig } from '../../../shared/types';
import { ReplyGate } from './reply-gate';
import { MouthFollower } from '../voice/mouth';
import { SpeechPlayer } from '../voice/player';
import { SpeechBubble } from './bubble';
import { Greeting } from './greeting';
import { NoticeQueue } from './notice-queue';
import { ChatInput } from './chat-input';
import { SPEECH_TAIL_MS, SpeechTurn } from './speech-turn';

const BUBBLE_GAP_PX = 6;
const THINKING_PLACEHOLDER = '…';
export { SPEECH_TAIL_MS };

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return `Something went wrong in my head... (${msg})`;
}

export interface Chat {
  /** Opens the input field (double-click on the model). */
  open(): void;
  /** Shows a system notice (voice status etc.) in the bubble with the given emotion. */
  notice(n: Notice): void;
  /** Per-frame: settles the emotion and moves the mouth. Call before the body takes `emotion` and `mouth`. */
  update(dt: number): void;
  /** Keeps the bubble above her head: its bottom centre goes just above `at` (client px). */
  placeBubble(at: Point | null): void;
  /** True while the speech bubble is on screen. */
  readonly bubbleVisible: boolean;
  /** The microphone is listening (counts as busy: main's event lines are not shown). */
  setListening(on: boolean): void;
  /** The reply's emotion (what she shows when nothing overrides it). */
  readonly emotion: Emotion;
  /** Mouth opening for this frame, 0..MOUTH_MAX. */
  readonly mouth: number;
  /** True once when a line that says hello appears: she waves. */
  takeGreeting(): boolean;
  /** "…" is on screen: the answer has no words yet. */
  readonly thinking: boolean;
  readonly listening: boolean;
  /** Input open, listening or bubble on screen. */
  readonly busy: boolean;
  /** Closes the text input without sending (quiet mode hides her). */
  closeInput(): void;
  /** Cuts the voice and the current reply short (the user spoke over her). */
  interrupt(): void;
  /** Starts a turn: `start` sends it and returns the turn id. `measureFrom` (performance.now) logs time to first sound. */
  submit(start: () => Promise<number>, opts?: { measureFrom?: number; label?: string }): void;
}

export interface ChatDeps {
  root: HTMLElement;
  /** Keeps the window interactive (true) or restores click-through (false) while the input is open. */
  setWindowForced(on: boolean): void;
  voice: VoiceConfig;
}

export function createChat({ root, setWindowForced, voice }: ChatDeps): Chat {
  const bubble = new SpeechBubble(root);
  const input = new ChatInput(root);

  let targetEmotion: Emotion = 'neutral';
  const gate = new ReplyGate();

  const player = new SpeechPlayer(voice.volume);
  const mouth = new MouthFollower();
  let mouthOpen = 0;

  const queue = new NoticeQueue();
  let showing: 'none' | 'reply' | 'notice' = 'none';
  let listening = false;
  const greeting = new Greeting();
  let eventPending = false; // a turn started by main is accepted, but its first text has not arrived (no bubble yet)

  /** Input open, recording, or bubble on screen: main's event lines must not interrupt. */
  const busy = (): boolean => input.isOpen || listening || bubble.visible;

  function showNotice(n: Notice): void {
    waiting = false;
    eventPending = false;
    greeting.drop();
    bubble.show();
    bubble.setText(n.text);
    targetEmotion = n.emotion;
    bubble.finish(n.holdMs);
    showing = 'notice';
  }

  /** Nothing is on screen: show the next queued notice, or tell main we are free. */
  function settle(): void {
    showing = 'none';
    const next = queue.next();
    if (next) {
      showNotice(next);
      return;
    }
    if (!busy() && !eventPending) window.neko.reportIdle();
  }

  input.onClose((submitted) => {
    setWindowForced(false);
    if (!submitted && showing === 'none' && !busy() && !eventPending) window.neko.reportIdle();
  });
  bubble.onHide(settle);
  let latestTicket = 0;
  let waiting = false; // the "..." placeholder is showing; the first text/error/done replaces it
  let measure: { from: number; label: string } | null = null;
  const turn = new SpeechTurn({
    enqueue: (seq, wav, mouth) => player.enqueue(seq, wav, mouth),
    end: (count) => player.end(count),
    stop: () => player.stop(),
    finish: () => bubble.finish(),
    finishAfterAudio: () => bubble.finishAfterAudio(),
    audioDone: (ms) => bubble.audioDone(ms)
  });

  player.onStart(() => {
    if (!measure) return;
    console.log(`[voice] first sound ${Math.round(performance.now() - measure.from)} ms after ${measure.label}`);
    measure = null;
  });
  player.onIdle(() => turn.idle());

  function submit(start: () => Promise<number>, opts?: { measureFrom?: number; label?: string }): void {
    turn.begin();
    eventPending = false;
    greeting.drop();
    showing = 'reply';
    measure = opts?.measureFrom !== undefined ? { from: opts.measureFrom, label: opts.label ?? 'submit' } : null;
    bubble.show();
    bubble.setText(THINKING_PLACEHOLDER);
    waiting = true;
    targetEmotion = 'neutral'; // do not carry the previous reply's face into the new turn
    const ticket = gate.beginSubmit();
    latestTicket = ticket;
    start()
      .then((id) => {
        if (id === 0 && ticket === latestTicket) {
          // main refused the message (no turn exists): do not leave "..." up forever
          gate.cancel();
          bubble.hideNow();
          waiting = false;
          settle();
          return;
        }
        gate.resolve(ticket, id).forEach(handleEvent);
      })
      .catch((err) => {
        console.error('[chat] sendMessage failed:', err);
        if (ticket !== latestTicket) return; // a newer submit owns the bubble now
        handleEvent({ type: 'error', message: errorText(err), requestId: 0 });
      });
  }

  input.onSubmit((text) =>
    submit(() => window.neko.sendMessage(text), { measureFrom: performance.now(), label: 'send' })
  );

  /** The user is busy (or a notice wants the bubble): drop the accepted-but-unshown event turn and stop main generating it. */
  function dropPendingEvent(): void {
    if (!eventPending) return;
    gate.cancel();
    eventPending = false;
    greeting.drop();
    showing = 'none';
    turn.interrupt();
    window.neko.interrupt();
  }

  function startMainTurn(id: number, greet: boolean): void {
    if (busy() || !gate.beginMain(id)) return; // the user is doing something: the event line is not shown
    turn.begin();
    measure = null;
    waiting = false;
    targetEmotion = 'neutral';
    showing = 'reply';
    eventPending = true;
    greeting.start(greet);
  }

  window.neko.onBrainEvent((e) => {
    if (e.type === 'start') startMainTurn(e.requestId, e.greet ?? false);
    else gate.accept(e).forEach(handleEvent);
  });
  window.neko.onVoiceMuted((muted) => {
    if (muted) turn.mute(); // silences the rest of this turn; idle hides the bubble if the reply was done
  });

  function handleEvent(e: ReplyEvent): void {
    switch (e.type) {
      case 'emotion':
        targetEmotion = e.emotion;
        break;
      case 'text':
        if (eventPending) {
          if (busy()) {
            dropPendingEvent(); // the user started something while the line was being written: the user wins
            break;
          }
          eventPending = false;
          greeting.shown();
          bubble.show();
        }
        if (waiting) {
          waiting = false;
          bubble.setText('');
        }
        bubble.append(e.delta);
        break;
      case 'done':
        if (eventPending) {
          eventPending = false; // an empty event turn shows nothing
          gate.cancel(); // its leftover events (speech-end) must not touch whatever settle() shows
          settle();
          break;
        }
        if (waiting) {
          waiting = false;
          bubble.setText(''); // empty reply: an empty bubble is hidden by CSS
        }
        // The bubble stays until the voice is done (speech-end / player idle decide when it hides).
        break;
      case 'error':
        if (eventPending) {
          eventPending = false; // errors of event turns are only logged by main
          gate.cancel();
          settle();
          break;
        }
        waiting = false;
        bubble.setText(e.message);
        targetEmotion = 'sad';
        turn.error(); // stops the voice, ignores the rest of the turn, finishes the bubble (after setText)
        break;
      case 'audio':
        turn.audio(e.seq, e.wav, e.mouth !== false);
        break;
      case 'speech-end':
        turn.speechEnd(e.count);
        break;
      case 'cut':
        gate.cancel();
        turn.interrupt();
        bubble.hideNow();
        waiting = false;
        eventPending = false;
        greeting.drop();
        settle();
        break;
    }
  }

  return {
    open() {
      setWindowForced(true);
      window.neko.focusWindow(); // renderer window.focus() alone is unreliable for this always-on-top window
      window.focus();
      dropPendingEvent();
      input.open();
    },
    submit,
    closeInput() {
      input.close();
    },
    get bubbleVisible() {
      return bubble.visible;
    },
    setListening(on) {
      listening = on;
      if (on) dropPendingEvent();
    },
    get emotion() {
      return targetEmotion;
    },
    get mouth() {
      return mouthOpen;
    },
    takeGreeting: () => greeting.take(),
    get thinking() {
      return waiting && bubble.visible;
    },
    get listening() {
      return listening;
    },
    get busy() {
      return busy();
    },
    interrupt() {
      turn.interrupt();
      bubble.hideNow();
      gate.cancel();
      waiting = false;
      eventPending = false;
      greeting.drop();
      showing = 'none';
      window.neko.interrupt(); // queued notices wait for the next settle()
    },
    notice(n) {
      dropPendingEvent(); // a user-triggered notice must not wait behind an invisible line
      const now = queue.post(n, showing === 'reply');
      if (now) showNotice(now);
    },
    update(dt) {
      if (!bubble.visible && !eventPending) targetEmotion = 'neutral';
      mouthOpen = mouth.update(player.level(), dt);
    },
    placeBubble(at) {
      if (at && bubble.visible) bubble.positionAt(at.x, at.y - BUBBLE_GAP_PX);
    }
  };
}
