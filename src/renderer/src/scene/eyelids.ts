/**
 * Eyelid closure 0..1 for the 'blink' expression: the strongest closure wins.
 * `minClosed` is the smoothed floor (petting, stretching). Waking from a doze (poke) is done by
 * `Doze.wake()` before this is called, so the doze value here is already 0.
 */
export function eyelidWeight(blink: number, doze: number, minClosed: number): number {
  return Math.max(blink, doze, minClosed);
}
