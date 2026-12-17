/**
 * Eyelid closure 0..1 for the 'blink' expression: the strongest closure wins.
 * `forceOpen` (poked while dozing) cancels the dozing closure only: a blink still blinks and
 * `minClosed` (petting, stretching) still holds.
 */
export function eyelidWeight(blink: number, doze: number, minClosed: number, forceOpen: boolean): number {
  return Math.max(blink, forceOpen ? 0 : doze, minClosed);
}
