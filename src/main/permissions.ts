/** Only the overlay may use the microphone (audio only); everything else is denied. */
export function isAllowedPermission(
  permission: string,
  mediaTypes: readonly string[] | undefined,
  fromOverlay: boolean
): boolean {
  return (
    fromOverlay &&
    permission === 'media' &&
    !!mediaTypes &&
    mediaTypes.length > 0 &&
    mediaTypes.every((t) => t === 'audio')
  );
}
