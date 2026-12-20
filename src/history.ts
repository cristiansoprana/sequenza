/** Undo/redo over immutable JSON snapshots. */
export class History {
  private past: string[] = [];
  private future: string[] = [];

  constructor(private current: string) {}

  /** Records a new state; returns false if nothing changed. */
  push(next: string): boolean {
    if (next === this.current) return false;
    this.past.push(this.current);
    // Also bounded in size: a diagram made from a HAR file can be large.
    let size = this.past.reduce((n, s) => n + s.length, 0);
    while (this.past.length > 200 || (this.past.length > 1 && size > 50_000_000)) size -= this.past.shift()!.length;
    this.current = next;
    this.future = [];
    return true;
  }

  undo(): string | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(this.current);
    return (this.current = previous);
  }

  redo(): string | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.current);
    return (this.current = next);
  }

  reset(state: string): void {
    this.current = state;
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
