export const DOZE_CLOSE_S = 1.5;
export const DOZE_OPEN_S = 0.3;
export const DOZE_HEAD_DEG = 8;

/** Eyelid/head weight for dozing: 0 awake .. 1 asleep. Closes slowly, opens quickly, linear. */
export class Doze {
  private on = false;
  private value = 0;

  set(on: boolean): void {
    this.on = on;
  }

  /** Wake her at once: the doze value drops to 0 and, if dozing is still on, closes again over DOZE_CLOSE_S. */
  wake(): void {
    this.value = 0;
  }

  update(dt: number): number {
    if (this.on) this.value = Math.min(1, this.value + dt / DOZE_CLOSE_S);
    else this.value = Math.max(0, this.value - dt / DOZE_OPEN_S);
    return this.value;
  }
}
