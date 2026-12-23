/** For how long the map lets the wheel be after a sheet or a list under the pointer has closed or scrolled. */
export const WHEEL_REST_MS = 600;

/**
 * Whether the wheel over the map is still meant for a sheet or a list that was under the pointer a moment ago. Somebody who turns the wheel to
 * read a list goes on turning it when the list closes under the pointer, or when the pointer drifts off it, and the map would zoom under their
 * hand.
 *
 * `sheetAt` says whether, at a point of the window, something other than the map lies under the pointer. Times are in milliseconds, on any
 * clock that does not run backwards.
 */
export class WheelRest {
  private until = 0;
  /** Where the pointer last was, while a sheet or a list was under it there. */
  private over: { x: number; y: number } | null = null;

  constructor(private readonly sheetAt: (x: number, y: number) => boolean) {}

  /** The pointer is at a point of the window, over a sheet or a list (`sheet`), or over the map. */
  pointer(x: number, y: number, sheet: boolean, now: number): void {
    this.look(now);
    this.over = sheet ? { x, y } : null;
  }

  /** Looks whether the sheet that was under the pointer has gone from under it. */
  look(now: number): void {
    if (this.over === null || this.sheetAt(this.over.x, this.over.y)) return;
    this.over = null;
    this.stir(now);
  }

  /** A list was scrolled. `under` says whether the pointer is over it. */
  scrolled(under: boolean, now: number): void {
    if (under) this.stir(now);
  }

  /** Whether the map lets the wheel be at `now`. */
  resting(now: number): boolean {
    this.look(now);
    return now < this.until;
  }

  private stir(now: number): void {
    this.until = now + WHEEL_REST_MS;
  }
}
