export type PlanStep<T> = { kind: 'item'; item: T } | { kind: 'wait' } | { kind: 'done' };

/**
 * Orders the chunks of one spoken turn by seq. A null item is a chunk that failed to decode and is
 * skipped. `done` only once `end(count)` is known and all `count` seqs have been consumed.
 */
export class PlaybackPlan<T> {
  private items = new Map<number, T | null>();
  private nextSeq = 0;
  private count: number | null = null;

  add(seq: number, item: T | null): void {
    this.items.set(seq, item);
  }

  end(count: number): void {
    this.count = count;
  }

  next(): PlanStep<T> {
    while (this.items.has(this.nextSeq)) {
      const item = this.items.get(this.nextSeq) as T | null;
      this.items.delete(this.nextSeq);
      this.nextSeq++;
      if (item !== null) return { kind: 'item', item };
    }
    if (this.count !== null && this.nextSeq >= this.count) return { kind: 'done' };
    return { kind: 'wait' };
  }

  reset(): void {
    this.items.clear();
    this.nextSeq = 0;
    this.count = null;
  }
}
