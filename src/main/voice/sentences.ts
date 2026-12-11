export const MAX_SENTENCE_CHARS = 180;

const ABBREVIATIONS = /(?:^|\s)(?:mr|mrs|ms|dr|st|vs|e\.g|i\.e)\.$/i;
// Terminal punctuation run, optional closing quotes/brackets, then whitespace.
const BOUNDARY = /[.!?…]+["')\]]*\s|\n/g;

export class SentenceSplitter {
  private buffer = '';

  push(delta: string): string[] {
    this.buffer += delta;
    const out: string[] = [];
    for (;;) {
      const end = this.findBoundary();
      if (end === -1) break;
      this.emit(out, this.buffer.slice(0, end));
      this.buffer = this.buffer.slice(end);
    }
    while (this.buffer.length > MAX_SENTENCE_CHARS) {
      const cut = this.cutPoint();
      this.emit(out, this.buffer.slice(0, cut));
      this.buffer = this.buffer.slice(cut);
    }
    return out;
  }

  end(): string[] {
    const out: string[] = [];
    this.emit(out, this.buffer);
    this.buffer = '';
    return out;
  }

  private emit(out: string[], piece: string): void {
    const t = piece.trim();
    if (t) out.push(t);
  }

  /** Index just past the first real boundary, or -1. */
  private findBoundary(): number {
    BOUNDARY.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BOUNDARY.exec(this.buffer))) {
      const end = m.index + m[0].length;
      if (m[0] !== '\n' && ABBREVIATIONS.test(this.buffer.slice(0, m.index + m[0].trimEnd().length))) continue;
      return end;
    }
    return -1;
  }

  /** Where to cut an over-long boundary-less buffer (> limit). */
  private cutPoint(): number {
    const head = this.buffer.slice(0, MAX_SENTENCE_CHARS + 1);
    let best = -1;
    for (const sep of [', ', '; ', ' - ']) {
      const i = head.lastIndexOf(sep);
      if (i !== -1) best = Math.max(best, i + sep.trimEnd().length);
    }
    if (best > 0 && best <= MAX_SENTENCE_CHARS) return best;
    const sp = head.slice(0, MAX_SENTENCE_CHARS).lastIndexOf(' ');
    if (sp > 0) return sp;
    return MAX_SENTENCE_CHARS;
  }
}
