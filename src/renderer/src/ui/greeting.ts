/**
 * Remembers that the line main is starting says hello, until its first words are on screen: only then she waves.
 * A line the user talked over (drop) never waves.
 */
export class Greeting {
  private pending = false;
  private ready = false;

  start(greet: boolean): void {
    this.pending = greet;
  }

  /** The line's first words are on screen. */
  shown(): void {
    if (this.pending) this.ready = true;
    this.pending = false;
  }

  drop(): void {
    this.pending = false;
  }

  /** True once per greeting. */
  take(): boolean {
    const now = this.ready;
    this.ready = false;
    return now;
  }
}
