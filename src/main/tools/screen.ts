// The screenshot lives only in memory: never written to disk, never logged.
import type { ForegroundInfo } from '../events/fullscreen';
import { isIgnored, type IgnoreRules } from '../events/ignore';
import type { ToolDef } from './registry';

export const SCREENSHOT_SIZE = { width: 1280, height: 720 };
export const JPEG_QUALITY = 80;
export const LOOK_TIMEOUT_MS = 20_000;

export function lookAtScreenTool(deps: {
  foreground(): ForegroundInfo | null;
  rules(): IgnoreRules;
  capture(): Promise<string | null>;
}): ToolDef {
  return {
    name: 'look_at_screen',
    description:
      "Take a screenshot of the user's screen and look at it. Only when the user asks you to look at their screen (Russian: посмотри на экран).",
    params: {
      properties: { question: { type: 'string', minLength: 1, maxLength: 300, description: 'What to look for or answer about the screen' } },
      required: ['question'],
    },
    timeoutMs: LOOK_TIMEOUT_MS,
    async run(args) {
      const fg = deps.foreground();
      if (fg && isIgnored(fg.app, fg.title, deps.rules())) {
        return { ok: false, text: 'Private window in front. Refuse to look, in character.', followUp: true };
      }
      const image = await deps.capture();
      if (!image) return { ok: false, text: "I couldn't see the screen.", followUp: true };
      return { ok: true, text: `Screenshot attached. Question: ${String(args.question)}`, image, followUp: true };
    },
  };
}

export async function captureScreen(): Promise<string | null> {
  try {
    const { desktopCapturer, screen } = await import('electron');
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: SCREENSHOT_SIZE });
    const primary = String(screen.getPrimaryDisplay().id);
    const source = sources.find((s) => s.display_id === primary) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) return null;
    return source.thumbnail.toJPEG(JPEG_QUALITY).toString('base64');
  } catch (e) {
    console.warn(`[screen] capture failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
