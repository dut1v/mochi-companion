import { EMOTIONS, type Emotion } from '../../shared/types';

export type ParsedPiece = { type: 'emotion'; emotion: Emotion } | { type: 'text'; delta: string };

const MAX_TAG_LENGTH = 24;

type State = 'start' | 'tag' | 'body';

/**
 * Parses a streamed LLM reply that begins with an emotion tag like `[annoyed]`.
 * Emits exactly one emotion piece (always before any text), then text deltas.
 */
export class EmotionStreamParser {
  private state: State = 'start';
  private buf = '';
  private trimLeading = false;

  push(chunk: string): ParsedPiece[] {
    const out: ParsedPiece[] = [];
    let s = chunk;

    if (this.state === 'start') {
      s = s.trimStart();
      if (s === '') return out;
      if (s[0] === '[') {
        this.state = 'tag';
        this.buf = '';
      } else {
        out.push({ type: 'emotion', emotion: 'neutral' });
        this.state = 'body';
        this.trimLeading = false;
      }
    }

    if (this.state === 'tag') {
      let i = 0;
      while (i < s.length && this.state === 'tag') {
        const c = s[i++];
        this.buf += c;
        if (c === ']') {
          const label = this.buf.slice(1, -1).trim().toLowerCase();
          const known = (EMOTIONS as readonly string[]).includes(label);
          out.push({ type: 'emotion', emotion: known ? (label as Emotion) : 'neutral' });
          this.buf = '';
          this.state = 'body';
          this.trimLeading = true;
        } else if (this.buf.length >= MAX_TAG_LENGTH) {
          out.push({ type: 'emotion', emotion: 'neutral' });
          out.push({ type: 'text', delta: this.buf });
          this.buf = '';
          this.state = 'body';
          this.trimLeading = false;
        }
      }
      s = s.slice(i);
    }

    if (this.state === 'body') {
      if (this.trimLeading) s = s.trimStart();
      if (s !== '') {
        this.trimLeading = false;
        out.push({ type: 'text', delta: s });
      }
    }

    return out;
  }

  end(): ParsedPiece[] {
    const out: ParsedPiece[] = [];
    if (this.state === 'start') {
      out.push({ type: 'emotion', emotion: 'neutral' });
    } else if (this.state === 'tag') {
      out.push({ type: 'emotion', emotion: 'neutral' });
      if (this.buf !== '') out.push({ type: 'text', delta: this.buf });
    }
    this.buf = '';
    this.state = 'body';
    return out;
  }
}
