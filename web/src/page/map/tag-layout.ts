/**
 * Where the tags over the heads of the people go on the screen. It has no PixiJS in it, so that the tests can run it without a browser.
 */
import { type Box, slideClear } from "./clear.ts";
import { clamp } from "./geometry.ts";

/** What one tag asks of the layout: whose it is, where the top of the head and the feet are on the screen, and how big the tag is. */
export interface Want {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the feet are, for a tag that a button over the map leaves no room over the head. */
  foot?: number;
}

/** Where a tag goes on the screen: its top left corner, and whether it is shown. */
export interface Spot {
  x: number;
  y: number;
  shown: boolean;
}

/** The space between the head and the tag over it, in pixels. */
export const GAP = 5;
/** The space between a tag and the one that is pushed up over it. */
const STACK = 2;
/** How many times a tag may be pushed up over the ones in front before it is left out. */
export const MAX_PUSH = 3;

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 && a.y < b.y + b.h + 1 && b.y < a.y + a.h + 1;

/**
 * Lays the tags out. Each hangs over its head, and the ones nearest the viewer (lowest on the screen) keep their place: a tag that would lie over
 * one that is placed is pushed up by its own height, up to `MAX_PUSH` times, and is left out if there is no room even then. A tag stays inside
 * the view, and one whose head is far outside it is left out. Every place a tag is tried in is inside the view (the tag of a head below the foot
 * of the view hangs at the foot of it), so that what is checked against the other tags and the boxes is where the tag ends. `avoid` are the boxes
 * of the page that lie over the map: a tag that one of them would cover slides along its line to the edge of the box, and is left out when its
 * head is under it. `taken` are the boxes of the names of the places, which keep their place: a tag that would lie over one is pushed up as it
 * is for another tag. `buttons` are the buttons that hang over the map: a tag that one of them would cover slides clear of it, or goes under the
 * person's feet, and is left out where neither can be done.
 */
export function placeTags(wants: readonly Want[], viewW: number, viewH: number, avoid: readonly Box[] = [], taken: readonly Box[] = [], buttons: readonly Box[] = []): Map<string, Spot> {
  const ordered = [...wants].sort((a, b) => b.y - a.y || (a.id < b.id ? -1 : 1));
  const placed: Box[] = [...taken];
  const spots = new Map<string, Spot>();
  for (const want of ordered) {
    const left = clamp(Math.round(want.x - want.w / 2), 4, Math.max(4, viewW - want.w - 4));
    const foot = Math.max(4, viewH - want.h - 4);
    const top = Math.round(want.y - GAP - want.h);
    let at: Box | null = null;
    let blocked = false;
    for (let push = 0; push <= MAX_PUSH && at === null && !blocked; push++) {
      const box = slideClear({ x: left, y: clamp(top - push * (want.h + STACK), 4, foot), w: want.w, h: want.h }, want.x, avoid, viewW);
      if (box === null) continue;
      const clear = slideClear(box, want.x, [...avoid, ...buttons], viewW);
      // A tag is not lifted over a button: it would read as the button's.
      if (clear === null) blocked = true;
      else if (!placed.some((other) => overlaps(clear, other))) at = clear;
    }
    if (blocked && want.foot !== undefined) {
      const under = slideClear({ x: left, y: clamp(Math.round(want.foot + NAME_GAP), 4, foot), w: want.w, h: want.h }, want.x, [...avoid, ...buttons], viewW);
      if (under !== null && !placed.some((other) => overlaps(under, other))) at = under;
    }
    if (at !== null) placed.push(at);
    const inView = want.x > -want.w && want.x < viewW + want.w && want.y > -20 && want.y < viewH + 40;
    spots.set(want.id, { x: at?.x ?? left, y: at?.y ?? clamp(top, 4, foot), shown: at !== null && inView });
  }
  return spots;
}

/** The space between a person's feet, or the top of their head, and their name tag, in pixels. */
export const NAME_GAP = 7;

/**
 * Where the name tag of a person goes, its top left corner: under their feet (`y`), or over their head (`head`) where `over`. A button that hangs
 * over the map (`buttons`) is kept clear: the tag slides to the side of it while it can still be over the person, or goes to the other side of the
 * person, or under the button.
 */
export function placeNameTag(at: { x: number; y: number; head: number; over?: boolean }, w: number, h: number, viewW: number, viewH: number, buttons: readonly Box[]): { x: number; y: number } {
  const x = clamp(at.x - w / 2, 4, Math.max(4, viewW - w - 4));
  const spot = (y: number): Box => ({ x, y: clamp(y, 4, Math.max(4, viewH - h - 4)), w, h });
  const under = spot(at.y + NAME_GAP);
  const over = spot((at.over === true ? at.y : at.head) - NAME_GAP - h);
  for (const box of at.over === true ? [over] : [under, over]) {
    const clear = slideClear(box, at.x, buttons, viewW);
    if (clear !== null) return { x: Math.round(clear.x), y: Math.round(clear.y) };
  }
  const first = at.over === true ? over : under;
  const lowest = Math.max(...buttons.filter((b) => b.x < first.x + w && first.x < b.x + b.w).map((b) => b.y + b.h));
  return { x: Math.round(first.x), y: Math.round(spot(lowest + STACK + 1).y) };
}
