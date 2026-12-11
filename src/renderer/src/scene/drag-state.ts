/** Tracks which pointer owns the current drag. Pure state, no DOM. */
export class DragSession {
  private activeId: number | null = null;

  get active(): boolean {
    return this.activeId !== null;
  }

  isOwner(pointerId: number): boolean {
    return this.activeId === pointerId;
  }

  /** Starts a drag; refused (false) if one is already running. */
  begin(pointerId: number): boolean {
    if (this.activeId !== null) return false;
    this.activeId = pointerId;
    return true;
  }

  /**
   * Ends the drag. With a pointerId, only the owning pointer may end it;
   * without one (blur, lost capture) it always ends. Idempotent: false if nothing to end.
   */
  end(pointerId?: number): boolean {
    if (this.activeId === null) return false;
    if (pointerId !== undefined && pointerId !== this.activeId) return false;
    this.activeId = null;
    return true;
  }
}
