/**
 * The festival night as a plan: who stands where, who walks the parade and how, and what the river carries. Everything here is a function of the
 * `festival` block of the ending (`ending.ts`), the town's scene and the seed (the tick of the ending), so that the same ending is staged the same
 * way whether the game was played to its end, a recording reached it, a finished save was loaded or a recording was taken to its end. It draws
 * nothing and has no PixiJS in it, so that the tests can run it without a browser; `stage.ts` draws it and `timeline.ts` says when each thing happens.
 *
 * The people of the picture are the `bearers` of the ending, who live in the districts (the houses) of the town. When the parade walks (`route`
 * is the bridge or the lane) about three in four of them take part: they walk it two abreast behind a head, over the mended bridge or along the lane
 * behind the temple, to the plaza before the ancestral hall, where the main lantern stands, and spread out there, those who come first nearest the
 * lantern. The rest stay by their doors with a lantern. Where the two families are together (`together`) the people of the Li side and of the Zhou side
 * walk side by side, a pair at a time, and stand mixed in the plaza; where they are not, the Li side walks at the head and the Zhou side at the tail,
 * with a gap between, and they stand one behind the other. Where there is no parade (`none`) everybody stays at their own door. Nobody of the house
 * of a slighted family walks.
 *
 * Each of the cast is drawn once, with the first part of `PARTS` that they have, and does the others from there. Those who light the main lantern stand
 * beside it, and so do the heads of the families who look on. Whoever leads walks at the head of the parade with the first lantern, the watchman a step
 * behind with the gong. The speaker stands on the free side of the lantern, the programme in front of the hall on the side away from the crowd, the
 * holders of stalls beside a stall of the market, and everybody else at the place the core says they are bound for. A stall that was given has a lamp
 * under its awning, and a passer-by minds it where its holder is somewhere else.
 *
 * The map is drawn from one side, so a building hides the ground behind it up the height of its roof: the strip of the plaza in front of the hall that is
 * not hidden by the temple's roof is about two rows deep, and it is on that strip that people stand, and the main street is walked on its upper side
 * where the tavern's roof would hide the lower.
 */
import type { Festival } from "../ending.ts";
import { chooseDir } from "../map/animate.ts";
import { CELL, CELL_DEPTH } from "../map/geometry.ts";
import type { Dir } from "../map/manifest.ts";
import { WILLOW_REACH } from "../map/sprites.ts";
import { willowCells } from "../map/town.ts";
import { type Cell, type Place, type Scene, terrainAt } from "../scene.ts";
import { Rng } from "./rng.ts";

/** The most people the picture draws, whatever the turnout (the core caps the block of the ending at the same number). */
export const MAX_BEARERS = 120;
/** How fast the parade walks, in pixels of the map a second: a little slower than the townsfolk walk, which is how a procession goes. */
export const WALK_PX_S = 31;
/** The distance along the route between one pair of people and the next, and the distance of each of the two lanes from the middle of the way, in pixels. */
export const PAIR_GAP_PX = 31;
export const LANE_PX = 11;
/** The empty stretch between the two camps of a parade whose families are not together, in pairs. */
export const CAMP_GAP_PAIRS = 3;

/** How far behind the one who leads the watchman walks, and how far the first pair walks behind the last of those at the head, in pixels along the route. */
export const GONG_BEHIND_PX = 26;
export const HEAD_GAP_PX = 40;
/** How much later the parade sets out when the night looks at the stalls of the market first, in seconds. */
export const STALLS_SECONDS = 6;

export const WATCHMAN = "gengfu";
/** The heads of the two families: where both stand by the main lantern, the Li head is on the left of it and the Zhou head on the right. */
export const FAMILY_HEADS = { fam_li: "li_laotai", fam_zhou: "zhou_zhanggui" } as const;

export interface Pt {
  x: number;
  y: number;
}

/** A point in cells of the grid, the middle of a cell being the cell plus a half. */
export type GridPoint = readonly [number, number];

/** A point of the grid, as a point of the map: pixels at a zoom of 1. */
export const toWorld = (gx: number, gy: number): Pt => ({ x: gx * CELL, y: gy * CELL_DEPTH });

// --- The way the parade goes -------------------------------------------------------------------------------------------

/** From the far west of the main street, over the stone bridge and on along the street to the plaza before the ancestral hall. */
export const ROUTE_BRIDGE: readonly GridPoint[] = [[0.5, 15.45], [40.6, 15.45], [41.5, 14.65]];
/** From the east road, round the temple by the lane behind it, and up the east end of the main street to the plaza. */
export const ROUTE_LANE: readonly GridPoint[] = [[44.5, 32.6], [44.5, 24.5], [55.5, 24.5], [55.5, 15.4], [54.7, 14.65], [53.6, 14.5]];

/** Where the camera meets the head of the parade: a point of the route and the second the head is there. */
export const MEET = {
  bridge: { at: [24.5, 15.45] as GridPoint, seconds: 3.6 },
  lane: { at: [44.5, 24.5] as GridPoint, seconds: 11.5 },
} as const;

/** The strip of the plaza that people stand on, as the sides of a box of the map in cells: not further south than the roof of the temple hides. */
export const PLAZA_ROWS = [13.3, 14.85] as const;
/** The part of the plaza the parade comes into, by the way it goes: from the west by the main street, or from the east by the lane. */
export const PLAZA_COLUMNS = { bridge: [42.2, 48.1], lane: [52.1, 54.9] } as const;

/** A line of the map drawn as one polyline, measured in pixels of the map. */
export class Polyline {
  readonly points: readonly Pt[];
  /** Distance from the start to each point. */
  readonly cum: readonly number[];
  readonly length: number;

  constructor(grid: readonly GridPoint[]) {
    this.points = grid.map(([gx, gy]) => toWorld(gx, gy));
    const cum = [0];
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1] as Pt;
      const b = this.points[i] as Pt;
      cum.push((cum[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.cum = cum;
    this.length = cum[cum.length - 1] ?? 0;
  }

  /** The point `u` pixels along the line (held to its ends) and the unit vector the line runs in there. */
  at(u: number): { x: number; y: number; tx: number; ty: number } {
    const last = this.points.length - 1;
    const at = Math.min(this.length, Math.max(0, u));
    let i = 1;
    while (i < last && (this.cum[i] as number) < at) i++;
    const a = this.points[i - 1] as Pt;
    const b = this.points[i] as Pt;
    const span = (this.cum[i] as number) - (this.cum[i - 1] as number);
    const f = span <= 0 ? 0 : (at - (this.cum[i - 1] as number)) / span;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const norm = Math.hypot(dx, dy) || 1;
    return { x: a.x + dx * f, y: a.y + dy * f, tx: dx / norm, ty: dy / norm };
  }

  /** How far along the line the nearest point to `p` is. */
  along(p: Pt): number {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1] as Pt;
      const b = this.points[i] as Pt;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const f = len2 <= 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      const d = Math.hypot(a.x + dx * f - p.x, a.y + dy * f - p.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = (this.cum[i - 1] as number) + Math.sqrt(len2) * f;
      }
    }
    return best;
  }

  /** How far `p` is from the line. */
  distance(p: Pt): number {
    const at = this.at(this.along(p));
    return Math.hypot(at.x - p.x, at.y - p.y);
  }
}

// --- Who the people are ------------------------------------------------------------------------------------------------

/** The three passers-by of the atlas, who the people of the picture are. */
export type Kind = "townsman" | "townswoman" | "child";
export const KIND_SPRITE: Readonly<Record<Kind, string>> = { townsman: "char.townsman", townswoman: "char.townswoman", child: "char.child" };

/** The side of the two families a district is on, which decides where its people walk in a parade whose families are apart. */
export type Camp = "li" | "zhou";
/** The colour of a hand lantern: the Li family's blue, the Zhou family's red, and the warm yellow of everybody else. */
export type Glow = "red" | "blue" | "gold";

export interface District {
  id: string;
  camp: Camp;
  glow: Glow;
  door: Cell;
  stands: Cell[];
}

export const LI_HOUSE = "p_li_house";
export const ZHOU_HOUSE = "p_zhou_house";

/** The first and the last column of the river in the scene. */
export function riverSpan(scene: Scene): [number, number] | null {
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (let y = 0; y < scene.rows.length; y++) {
    for (let x = 0; x < (scene.rows[y] ?? "").length; x++) {
      if (terrainAt(scene, x, y) === "river") {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
    }
  }
  return Number.isFinite(first) ? [first, last] : null;
}

/** The first and the last column of the water in each row of the map: the river bends, and where a bridge or a pier crosses it the row has the water of the row above. */
export type RiverBed = ReadonlyArray<readonly [number, number]>;

export function riverBedOf(scene: Scene): RiverBed {
  const bed: Array<[number, number] | null> = [];
  for (let y = 0; y < scene.height; y++) {
    let first = Number.POSITIVE_INFINITY;
    let last = Number.NEGATIVE_INFINITY;
    for (let x = 0; x < scene.width; x++) {
      if (terrainAt(scene, x, y) === "river") {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
    }
    bed.push(Number.isFinite(first) ? [first, last] : null);
  }
  const span = riverSpan(scene) ?? [0, 0];
  let before: [number, number] = bed.find((row): row is [number, number] => row !== null) ?? [span[0], span[1]];
  return bed.map((row) => {
    if (row !== null) before = row;
    return before;
  });
}

/** The districts the ending has people in, in the order the ending lists them: those that are places of the scene with a door. */
export function districtsOf(festival: Festival, scene: Scene): District[] {
  const river = riverSpan(scene);
  const out: District[] = [];
  for (const id of Object.keys(festival.bearers)) {
    const place = scene.places.find((p) => p.id === id);
    if (place === undefined || place.door === null) continue;
    const west = river === null ? place.door[0] < scene.width / 2 : place.door[0] < river[0];
    const camp: Camp = id === LI_HOUSE ? "li" : id === ZHOU_HOUSE ? "zhou" : west ? "li" : "zhou";
    out.push({ id, camp, glow: id === LI_HOUSE ? "blue" : id === ZHOU_HOUSE ? "red" : "gold", door: place.door, stands: place.stands });
  }
  return out;
}

/** The number of people for each district: the ending's, or if they add up to more than `MAX_BEARERS`, shared down to it by the largest remainder. */
export function bearerCounts(festival: Festival, known: readonly string[]): Array<[string, number]> {
  const rows = known.map((id): [string, number] => [id, Math.max(0, Math.trunc(festival.bearers[id] ?? 0))]).filter(([, n]) => n > 0);
  const total = rows.reduce((sum, [, n]) => sum + n, 0);
  if (total <= MAX_BEARERS) return rows;
  const shares = rows.map(([id, n], order) => ({ id, order, whole: Math.floor((n * MAX_BEARERS) / total), rest: (n * MAX_BEARERS) % total }));
  let left = MAX_BEARERS - shares.reduce((sum, s) => sum + s.whole, 0);
  for (const s of [...shares].sort((a, b) => b.rest - a.rest || a.order - b.order)) {
    if (left <= 0) break;
    s.whole++;
    left--;
  }
  return shares.filter((s) => s.whole > 0).map((s): [string, number] => [s.id, s.whole]);
}

// --- The mood of the ending --------------------------------------------------------------------------------------------

/** How the night feels: the share of the lights the ending has, the share of the people who walk, and how many lanterns the river carries. */
export interface Mood {
  /** How bright the lanterns are, from 0 to 1. */
  glow: number;
  /** The share of the people of each district who walk the parade, if it walks. */
  march: number;
  /** The share of the river's lanterns, from 0 to 1. */
  river: number;
}

/** The mood of an ending: a full night is bright and the people come out, a night that is just enough is a little less, a scattered one is dim. */
export function moodOf(endingId: string): Mood {
  if (endingId === "ending_full") return { glow: 1, march: 0.8, river: 1 };
  if (endingId === "ending_split") return { glow: 0.72, march: 0.6, river: 0.55 };
  return { glow: 0.88, march: 0.7, river: 0.8 };
}

// --- The people --------------------------------------------------------------------------------------------------------

export interface Bearer {
  id: number;
  district: string;
  camp: Camp;
  glow: Glow;
  kind: Kind;
  role: "march" | "stay";
  /** For a walker: the place in the line behind the head, counting pairs, and the lane (-1 on the left of the way, 1 on the right). */
  slot: number;
  lane: -1 | 1;
  /** A little of the way along, to keep the line from being a row of equals, in pixels. */
  stagger: number;
  /** Where a walker stands once it is in the plaza, or where a person who stays stands, in pixels of the map. */
  spot: Pt;
  /** The way a person who stays faces. */
  face: Dir;
  /** For the cycle of breathing and of the stride, so that two people are not in step. */
  phase: number;
}

/** A person of the cast, or the manager, standing where the plan puts them. */
export interface Standing {
  id: string;
  x: number;
  y: number;
  dir: Dir;
}

/** The parts a person of the cast can have, in the order that decides where they stand: the first that they have. */
export const PARTS = ["lighter", "beside", "leader", "gong", "speaker", "programme", "stall", "named"] as const;
export type Part = (typeof PARTS)[number];

/** How a person walks at the head of the parade. */
export interface March {
  /** How far behind the head of the parade they walk along the route, in pixels. */
  behind: number;
  /** The way from the end of the route to where they stand, the end of the route first. */
  way: readonly Pt[];
  /** The colour of the first lantern, which they carry, or null for one who carries none (the watchman has the gong). */
  lantern: Glow | null;
}

/** One of the cast as drawn: where they come to stand, with which part, and how they get there if they walk at the head. */
export interface Actor extends Standing {
  part: Part;
  march: March | null;
}

/** A passer-by who minds a stall whose holder is somewhere else. */
export interface Minder extends Standing {
  kind: Kind;
}

export interface Plan {
  route: Festival["route"];
  together: boolean;
  seed: number;
  /** The way the parade walks (null if it does not). */
  line: Polyline | null;
  /** Where the head of the parade is at second 0, in pixels along the line. */
  headStart: number;
  /** How much later than usual the parade sets out, in seconds: the time the night looks at the stalls first. */
  delay: number;
  /** How far behind the head the first pair walks, in pixels: room for those who walk at the head. */
  lead: number;
  bearers: Bearer[];
  /** Each of the cast once, in the order of the parts. */
  cast: Actor[];
  /** Those of the cast who stand where they do only because they are bound there, and those who light the main lantern. */
  named: Actor[];
  lighters: Actor[];
  /** Who speaks under the main lantern, and who is first on the programme, or "". */
  speaker: string;
  performer: string;
  /** Whether the speaker has words to say. */
  speaks: boolean;
  /** Where the crowd is from the main lantern, across: -1 west of it, 1 east of it. */
  crowd: -1 | 1;
  /** The lamps of the stalls that were given, the passers-by who mind them, and the point of the market the camera looks at. */
  lamps: Pt[];
  minders: Minder[];
  market: Pt;
  manager: Standing;
  lantern: Pt;
  /** The plaza before the hall, as a box of the map and the spots people stand on in it. */
  plaza: { x0: number; y0: number; x1: number; y1: number };
  mood: Mood;
}

const KIND_ODDS: ReadonlyArray<readonly [Kind, number]> = [
  ["townsman", 0.4],
  ["townswoman", 0.4],
  ["child", 0.2],
];

function kindFor(rng: Rng): Kind {
  let at = rng.next();
  for (const [kind, odds] of KIND_ODDS) {
    if (at < odds) return kind;
    at -= odds;
  }
  return "townsman";
}

const PLACE_FALLBACK = { bridge: [27, 15], hall: [50, 13], teahouse: [34, 14], li: [7, 5], zhou: [36, 5] } as const;

/** The door of a place of the scene, or the cell the town has had it at. */
export function doorOf(scene: Scene, id: string, fallback: GridPoint): GridPoint {
  const door = scene.places.find((p) => p.id === id)?.door ?? null;
  return door === null ? fallback : [door[0], door[1]];
}

/** The places the plan anchors on. */
export function anchorsOf(scene: Scene): { bridge: GridPoint; hall: GridPoint; teahouse: GridPoint; li: GridPoint; zhou: GridPoint; lantern: Pt } {
  const hall = doorOf(scene, "p_clan_hall", PLACE_FALLBACK.hall);
  return {
    bridge: doorOf(scene, "p_bridge", PLACE_FALLBACK.bridge),
    hall,
    teahouse: doorOf(scene, "p_teahouse", PLACE_FALLBACK.teahouse),
    li: doorOf(scene, LI_HOUSE, PLACE_FALLBACK.li),
    zhou: doorOf(scene, ZHOU_HOUSE, PLACE_FALLBACK.zhou),
    lantern: toWorld(hall[0] + 0.5, hall[1] + 1.6),
  };
}

const STREETS = new Set(["street", "lane", "bank"]);

/** The cells of the town that a person can stand on beside a door: street, lane and bank, and grass after those. */
function standable(scene: Scene, x: number, y: number): number {
  const terrain = terrainAt(scene, x, y);
  if (terrain === null) return 0;
  if (STREETS.has(terrain)) return terrain === "street" ? 3 : 2;
  return terrain === "grass" ? 1 : 0;
}

/**
 * The spots of the plaza, as many as are wanted if the box can hold them at all: a jittered grid over the box, as open as it can be and closer where there
 * are many, in the order of how near each is to `from`, nearest first, so that those who arrive first stand nearest the lantern. Spots too near a lantern or
 * a person already standing there are left out.
 */
export function plazaSpots(box: Plan["plaza"], avoid: readonly Pt[], from: Pt, rng: Rng, wanted: number): Pt[] {
  const spots: Pt[] = [];
  for (let step = 0; spots.length < wanted && step < 4; step++) {
    spots.length = 0;
    const dx = (0.62 - step * 0.1) * CELL;
    const dy = (0.5 - step * 0.08) * CELL_DEPTH;
    for (let y = box.y0 + dy / 2; y <= box.y1; y += dy) {
      for (let x = box.x0 + dx / 2; x <= box.x1; x += dx) {
        const p = {
          x: Math.min(box.x1, Math.max(box.x0, x + rng.range(-0.14, 0.14) * CELL)),
          y: Math.min(box.y1, Math.max(box.y0, y + rng.range(-0.14, 0.14) * CELL_DEPTH)),
        };
        if (avoid.some((a) => Math.hypot(a.x - p.x, (a.y - p.y) * (CELL / CELL_DEPTH)) < 0.85 * CELL)) continue;
        spots.push(p);
      }
    }
  }
  return spots.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y) || a.x - b.x || a.y - b.y);
}

/** Where a named person stands: the places they are bound for have their door and their stands, and the k-th person there takes the k-th of these. */
export function placeNamed(named: Festival["named"], scene: Scene, skip: ReadonlySet<string> = new Set()): Standing[] {
  const used = new Map<string, number>();
  const out: Standing[] = [];
  for (const { npc, place: placeId } of named) {
    if (skip.has(npc)) continue;
    const place: Place | undefined = scene.places.find((p) => p.id === placeId);
    if (place === undefined) continue;
    const cells: Cell[] = [...(place.door === null ? [] : [place.door]), ...place.stands];
    if (cells.length === 0) cells.push([place.rect.x, place.rect.y]);
    const k = used.get(placeId) ?? 0;
    used.set(placeId, k + 1);
    const cell = cells[k % cells.length] as Cell;
    // A place with more people than cells has the extra ones a little to the side of the first round.
    const round = Math.floor(k / cells.length);
    const at = toWorld(cell[0] + 0.5 + round * 0.32, cell[1] + 0.5 + round * 0.12);
    out.push({ id: npc, x: at.x, y: at.y, dir: "down" });
  }
  return out;
}

/** Where the people who light the main lantern stand: one on each side of it, facing it, or the one of them on its left. */
export function lighterSpots(lighter: readonly string[], lantern: Pt): Standing[] {
  const apart = 1.2 * CELL;
  if (lighter.length === 0) return [];
  if (lighter.length === 1) return [{ id: lighter[0] as string, x: lantern.x - apart, y: lantern.y, dir: "right" }];
  return lighter.map((id, i) => ({ id, x: lantern.x + (i - (lighter.length - 1) / 2) * 2 * apart, y: lantern.y, dir: (i < lighter.length / 2 ? "right" : "left") as Dir }));
}

/** The ground between two points, with a row of the map taken as deep as a column is wide, in pixels. */
const ground = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, (a.y - b.y) * (CELL / CELL_DEPTH));

/** Whether a person can stand on a point of the map: on ground that people walk on, and not in a building. */
export function canStand(scene: Scene, p: Pt): boolean {
  const x = Math.floor(p.x / CELL);
  const y = Math.floor(p.y / CELL_DEPTH);
  if (scene.buildings.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) return false;
  const terrain = terrainAt(scene, x, y);
  return terrain !== null && (STREETS.has(terrain) || terrain === "grass" || terrain === "bridge" || terrain === "pier");
}

/** Whether the leaves of a willow hang over a point, as the map draws the tree: somebody who stands there is half hidden. */
export function underLeaves(scene: Scene, p: Pt): boolean {
  const x = p.x / CELL;
  const y = p.y / CELL_DEPTH;
  return willowCells(scene, WILLOW_REACH).some(([wx, wy]) => x > wx - 1.2 && x < wx + 2.2 && y > wy - 3 && y < wy + 1);
}

/** A stall of the market: its footprint in cells. */
export interface Stall {
  x: number;
  y: number;
  w: number;
}

const MARKET_STALLS: readonly Stall[] = [
  { x: 16, y: 19, w: 2 },
  { x: 20, y: 19, w: 2 },
  { x: 16, y: 22, w: 2 },
  { x: 20, y: 22, w: 2 },
];

/** The two stalls of the front row of the market and the two of the back row, west to east. */
export function stallsOf(scene: Scene): { front: Stall[]; back: Stall[] } {
  const found = scene.buildings.filter((b) => b.place === "p_market").map((b) => ({ x: b.x, y: b.y, w: b.w }));
  const all = [...(found.length >= 4 ? found : MARKET_STALLS)].sort((a, b) => a.y - b.y || a.x - b.x);
  return { front: all.slice(0, 2), back: all.slice(2, 4) };
}

/**
 * The stall of each holder and the point beside it where they stand. In front there is one to a stall, at the outer end of it. Behind there is one to
 * a stall, and then a second at the other end of each, so that two share a stall where there are more than two. Where a willow hangs over the end of a
 * stall, its holder stands a row further back.
 */
export function stallStands(stalls: Festival["stalls"], scene: Scene): Array<{ npc: string; stall: Stall; at: Pt }> {
  const { front, back } = stallsOf(scene);
  const beside = (s: Stall, x: number): readonly [Stall, Pt] => {
    const at = toWorld(x, s.y + 0.5);
    return [s, underLeaves(scene, at) ? toWorld(x, s.y - 0.5) : at];
  };
  const west = (s: Stall) => beside(s, s.x - 0.5);
  const east = (s: Stall) => beside(s, s.x + s.w + 0.5);
  const [f0, f1] = front as [Stall, Stall];
  const [b0, b1] = back as [Stall, Stall];
  const places = { front: [west(f0), east(f1)], back: [west(b0), east(b1), east(b0), west(b1)] };
  const used = { front: 0, back: 0 };
  const out: Array<{ npc: string; stall: Stall; at: Pt }> = [];
  for (const { npc, row } of stalls) {
    const place = places[row][used[row]++];
    if (place !== undefined) out.push({ npc, stall: place[0], at: place[1] });
  }
  return out;
}

/** Where the lamp of a stall hangs: under the middle of its awning. */
export const lampOf = (stall: Stall): Pt => ({ x: (stall.x + stall.w / 2) * CELL, y: (stall.y + 1) * CELL_DEPTH - 30 });

/** The middle of the market, between its two rows of stalls, which the camera looks at. */
export function marketOf(scene: Scene): Pt {
  const { front, back } = stallsOf(scene);
  const all = [...front, ...back];
  const x = all.reduce((sum, s) => sum + s.x + s.w / 2, 0) / all.length;
  const y = all.reduce((sum, s) => sum + s.y + 0.5, 0) / all.length;
  return toWorld(x, y);
}

/** Where a person who is bound for an end of the bridge stands, in cells: south of the way of the parade first, then north of it. */
const BRIDGE_ENDS: Readonly<Record<"west" | "east", readonly GridPoint[]>> = {
  west: [[23.5, 17.2], [22.5, 17.2], [21.5, 17.2], [20.5, 17.2], [22.5, 14.4], [21.5, 14.4], [20.5, 14.4], [19.5, 17.2]],
  east: [[30.5, 17.2], [31.5, 17.2], [32.5, 17.2], [33.5, 17.2], [30.5, 14.4], [31.5, 14.4], [32.5, 14.4], [34.5, 17.2]],
};

/** The rows of the plaza beside the main lantern: the one the lantern stands on, and the one behind it, in front of the hall. */
const LANTERN_ROW = 14.6;
const HALL_ROW = 13.55;

/** What the places of the cast are chosen on. */
interface Ground {
  scene: Scene;
  line: Polyline | null;
  lantern: Pt;
  crowd: -1 | 1;
}

/** The cast as it is placed, and the points that are taken. */
class Placing {
  readonly actors: Actor[] = [];
  readonly taken: Pt[];

  constructor(
    private readonly on: Ground,
    taken: Pt[],
  ) {
    this.taken = taken;
  }

  get(id: string): Actor | undefined {
    return this.actors.find((a) => a.id === id);
  }

  has(id: string): boolean {
    return this.get(id) !== undefined;
  }

  /** Puts a person on a point with a part, unless they are placed already, and returns them as placed. */
  put(id: string, part: Part, p: Pt, dir: Dir): Actor {
    const already = this.get(id);
    if (already !== undefined) return already;
    const actor: Actor = { id, part, x: p.x, y: p.y, dir, march: null };
    this.actors.push(actor);
    this.taken.push({ x: p.x, y: p.y });
    return actor;
  }

  /** Whether a point is open: ground to stand on, clear of the way of the parade, of the lantern and of everybody placed. */
  free(p: Pt): boolean {
    const { scene, line, lantern } = this.on;
    if (!canStand(scene, p) || ground(p, lantern) < 0.95 * CELL) return false;
    if (line !== null && line.distance(p) < 0.9 * CELL_DEPTH) return false;
    return this.taken.every((t) => ground(p, t) >= 0.75 * CELL);
  }

  /** The point where it is free, else the nearest free one round it. */
  near(p: Pt): Pt {
    if (this.free(p)) return p;
    for (let r = 1; r <= 20; r++) {
      for (let i = 0; i < 16; i++) {
        const angle = Math.PI / 2 + (i * Math.PI) / 8;
        const q = { x: p.x + Math.cos(angle) * r * 0.25 * CELL, y: p.y + Math.sin(angle) * r * 0.25 * CELL_DEPTH };
        if (this.free(q)) return q;
      }
    }
    return p;
  }

  /** The first free one of some points beside the lantern, each as cells east of it and a row, else the free point nearest the first. */
  beside(offsets: ReadonlyArray<readonly [number, number]>): Pt {
    const points = offsets.map(([dx, row]) => ({ x: this.on.lantern.x + dx * CELL, y: row * CELL_DEPTH }));
    return points.find((p) => this.free(p)) ?? this.near(points[0] as Pt);
  }
}

/** The way from the end of the route to a point: straight, or south round the lantern and those by it where the straight way goes through them. */
function wayTo(end: Pt, to: Pt, lantern: Pt, others: readonly Pt[]): Pt[] {
  const through = (p: Pt, clear: number): boolean => {
    const dx = to.x - end.x;
    const dy = to.y - end.y;
    const len2 = dx * dx + dy * dy;
    const f = len2 <= 0 ? 0 : Math.min(1, Math.max(0, ((p.x - end.x) * dx + (p.y - end.y) * dy) / len2));
    return f > 0 && f < 1 && ground(p, { x: end.x + dx * f, y: end.y + dy * f }) < clear * CELL;
  };
  if (!through(lantern, 0.9) && !others.some((p) => through(p, 0.55))) return [end, to];
  const south = lantern.y + CELL_DEPTH;
  return [end, { x: end.x, y: south }, { x: to.x, y: south }, to];
}

/** The glow of the first lantern: the colour of the family of the one who carries it, else gold. */
function glowOf(scene: Scene, id: string): Glow {
  const family = scene.cast.find((c) => c.id === id)?.family;
  return family === "fam_li" ? "blue" : family === "fam_zhou" ? "red" : "gold";
}

/**
 * Each of the cast once, with the first of their parts, placed in the order of the parts. Also those who walk at the head, the lamps of the stalls
 * that were given, and the passers-by who mind a stall whose holder is elsewhere.
 */
function castOf(festival: Festival, on: Ground, manager: Standing, seed: number): { actors: Actor[]; heads: Actor[]; lamps: Pt[]; minders: Minder[] } {
  const { scene, line, lantern, crowd } = on;
  const cast = new Placing(on, [{ x: manager.x, y: manager.y }]);

  for (const spot of lighterSpots(festival.lighter, lantern)) cast.put(spot.id, "lighter", spot, spot.dir);

  // The heads of the families who look on: on the other side of a lighter who is one of them, else further out on each side.
  const lighterIsHead = festival.lighter.length === 1 && (Object.values(FAMILY_HEADS) as readonly string[]).includes(festival.lighter[0] as string);
  for (const id of festival.beside) {
    if (cast.has(id)) continue;
    const zhou = id === FAMILY_HEADS.fam_zhou || scene.cast.find((c) => c.id === id)?.family === "fam_zhou";
    const side = lighterIsHead ? 1 : zhou ? 1 : -1;
    const reach = lighterIsHead || festival.lighter.length === 0 ? 1.2 : 2.3;
    const spot = cast.beside([
      [side * reach, LANTERN_ROW],
      [side * (reach + 0.8), LANTERN_ROW],
      [-side * reach, LANTERN_ROW],
    ]);
    cast.put(id, "beside", spot, spot.x < lantern.x ? "right" : "left");
  }

  // Those at the head of the parade, where there is one: the leader, and the watchman a step behind where somebody else leads.
  const walking = line === null ? [] : [festival.leader, festival.gong].filter((id, i, all) => id !== "" && all.indexOf(id) === i);
  const heads: Actor[] = [];
  for (const id of walking) {
    let actor = cast.get(id);
    if (actor === undefined) {
      // At the front of the crowd, the watchman behind the leader, further from the lantern.
      const front: ReadonlyArray<readonly [number, number]> =
        crowd < 0
          ? [[-2.3, LANTERN_ROW], [-3.15, LANTERN_ROW], [-4.0, LANTERN_ROW], [-2.6, HALL_ROW], [-3.45, HALL_ROW]]
          : [[2.9, HALL_ROW], [3.75, HALL_ROW], [2.3, LANTERN_ROW], [3.3, LANTERN_ROW], [4.15, LANTERN_ROW]];
      const first = heads[0];
      const behind: ReadonlyArray<readonly [number, number]> = first === undefined ? [] : [[(first.x - lantern.x) / CELL + crowd * 0.85, first.y / CELL_DEPTH]];
      const spot = cast.beside([...behind, ...front]);
      actor = cast.put(id, id === festival.leader ? "leader" : "gong", spot, crowd < 0 ? "right" : "left");
    }
    heads.push(actor);
  }

  // The speaker, beside the lantern on the free side, facing the crowd.
  const towards: Dir = crowd < 0 ? "left" : "right";
  if (festival.speaker !== "" && !cast.has(festival.speaker)) {
    const spot = cast.beside([
      [1.2, LANTERN_ROW],
      [-1.2, LANTERN_ROW],
      [2.3, LANTERN_ROW],
      [-2.3, LANTERN_ROW],
      [3.1, LANTERN_ROW],
      [-3.1, LANTERN_ROW],
      [1.6, HALL_ROW],
      [-1.6, HALL_ROW],
    ]);
    cast.put(festival.speaker, "speaker", spot, towards);
  }

  // The programme, in the order of its numbers from the lantern outwards, on the side away from the crowd. Those who light the lantern, the heads and
  // the speaker are nearer to it, so the first of the programme stands beyond them, in the front row, where the whole of them is seen, and the others
  // go on outwards, one in the row behind and one in front by turns.
  const away = -crowd;
  const along: ReadonlyArray<readonly [number, number]> = [
    ...[3.2, 3.65, 4.15, 4.6, 5.05].map((dx, i) => [away * dx, i % 2 === 0 ? LANTERN_ROW : HALL_ROW] as const),
    ...[1.75, 2.7].map((dx) => [away * dx, HALL_ROW] as const),
    ...[2.25].map((dx) => [away * dx, LANTERN_ROW] as const),
    ...[5.5, 6.2].map((dx) => [away * dx, HALL_ROW] as const),
  ];
  for (const { npc } of festival.programme) {
    if (!cast.has(npc)) cast.put(npc, "programme", cast.beside(along), "down");
  }

  // The stalls: a lamp for each that was given, its holder beside it, or a passer-by where the holder is somewhere else.
  const lamps: Pt[] = [];
  const minders: Minder[] = [];
  const kind = new Rng(seed, "minders");
  for (const { npc, stall, at } of stallStands(festival.stalls, scene)) {
    const lamp = lampOf(stall);
    if (!lamps.some((l) => l.x === lamp.x && l.y === lamp.y)) lamps.push(lamp);
    if (!cast.has(npc)) cast.put(npc, "stall", at, "down");
    else {
      minders.push({ id: `minder-${minders.length}`, x: at.x, y: at.y, dir: "down", kind: kind.next() < 0.5 ? "townsman" : "townswoman" });
      cast.taken.push(at);
    }
  }

  // Everybody else where they are bound for: those at an end of the bridge first, then the others as they stand by their places.
  for (const { npc, spot } of festival.named) {
    if (spot === undefined || cast.has(npc)) continue;
    const points = BRIDGE_ENDS[spot].map(([gx, gy]) => toWorld(gx, gy));
    cast.put(npc, "named", points.find((p) => cast.free(p)) ?? cast.near(points[0] as Pt), spot === "west" ? "right" : "left");
  }
  const rest = festival.named.filter((n) => n.spot === undefined);
  for (const who of placeNamed(rest, scene, new Set(cast.actors.map((a) => a.id)))) {
    // Nobody stands behind the lantern or on the people who light it.
    const near = [lantern, ...cast.actors.filter((a) => a.part === "lighter")].some((p) => ground(p, who) < 1.3 * CELL);
    const x = near ? who.x + (who.x < lantern.x ? -1.6 : 1.6) * CELL : who.x;
    cast.put(who.id, "named", cast.near({ x, y: who.y }), who.dir);
  }

  // The way of each who walks at the head, from the end of the route to where they stand.
  if (line !== null) {
    const end = line.at(line.length);
    heads.forEach((actor, i) => {
      const others = cast.actors.filter((a) => a !== actor && (a.part === "lighter" || a.part === "beside"));
      const way = wayTo({ x: end.x, y: end.y }, { x: actor.x, y: actor.y }, lantern, others);
      actor.march = { behind: i * GONG_BEHIND_PX, way, lantern: i > 0 || actor.id === WATCHMAN ? null : glowOf(scene, actor.id) };
    });
  }
  return { actors: cast.actors, heads, lamps, minders };
}

/** The plan of the night for an ending. `seed` is the tick of the ending. */
export function buildPlan(festival: Festival, scene: Scene, seed: number, endingId: string): Plan {
  const mood = moodOf(endingId);
  const anchors = anchorsOf(scene);
  const route = festival.route;
  const line = route === "none" ? null : new Polyline(route === "bridge" ? ROUTE_BRIDGE : ROUTE_LANE);
  const meet = route === "bridge" ? MEET.bridge : MEET.lane;
  const delay = line !== null && festival.stalls.length > 0 ? STALLS_SECONDS : 0;
  const headStart = line === null ? 0 : line.along(toWorld(meet.at[0], meet.at[1])) - WALK_PX_S * (meet.seconds + delay);

  const lantern = anchors.lantern;
  const crowd: -1 | 1 = route === "lane" ? 1 : -1;
  const manager: Standing = { id: "player", ...toWorld(23.4, 14.5), dir: "right" };
  const { actors: cast, heads, lamps, minders } = castOf(festival, { scene, line, lantern, crowd }, manager, seed);
  const named = cast.filter((a) => a.part === "named");
  const lighters = cast.filter((a) => a.part === "lighter");
  const lead = heads.length === 0 ? 0 : HEAD_GAP_PX + (heads.length - 1) * GONG_BEHIND_PX;
  const columns = route === "lane" ? PLAZA_COLUMNS.lane : PLAZA_COLUMNS.bridge;
  const plaza = { x0: columns[0] * CELL, y0: PLAZA_ROWS[0] * CELL_DEPTH, x1: columns[1] * CELL, y1: PLAZA_ROWS[1] * CELL_DEPTH };

  const districts = districtsOf(festival, scene);
  const counts = bearerCounts(festival, districts.map((d) => d.id));
  const rng = new Rng(seed, "bearers");
  const bearers: Bearer[] = [];
  for (const [id, n] of counts) {
    const district = districts.find((d) => d.id === id) as District;
    // Nobody of a slighted family's house walks: they stay by their own door with their lanterns.
    const stays = line === null || (festival.slighted !== "" && id === (festival.slighted === "fam_li" ? LI_HOUSE : ZHOU_HOUSE));
    const marching = stays ? 0 : Math.round(n * mood.march);
    for (let k = 0; k < n; k++) {
      bearers.push({
        id: bearers.length,
        district: id,
        camp: district.camp,
        glow: district.glow,
        kind: kindFor(rng),
        role: k < marching ? "march" : "stay",
        slot: 0,
        lane: -1,
        stagger: rng.range(-0.22, 0.22) * PAIR_GAP_PX,
        spot: { x: 0, y: 0 },
        face: "down",
        phase: rng.next(),
      });
    }
  }

  // The order of the line: pairs, a camp of each side by side where the families are together, one camp then a gap and the other where they are not.
  const walkers = bearers.filter((b) => b.role === "march");
  const order = (camp: Camp): Bearer[] => walkers.filter((b) => b.camp === camp);
  const li = order("li");
  const zhou = order("zhou");
  const lane = (n: number): -1 | 1 => (n % 2 === 0 ? -1 : 1);
  if (festival.together) {
    // A pair is one of each family, left and right, until one family has no more, and then two of the other.
    let slot = 0;
    const a = [...li];
    const b = [...zhou];
    while (a.length > 0 || b.length > 0) {
      const left = a.shift();
      const right = b.shift();
      if (left !== undefined && right !== undefined) {
        left.slot = slot;
        left.lane = -1;
        right.slot = slot;
        right.lane = 1;
        slot++;
      } else {
        const rest = [left, right].filter((x): x is Bearer => x !== undefined);
        const more = a.length > 0 ? a : b;
        const second = more.shift();
        const pair = [...rest, ...(second === undefined ? [] : [second])];
        pair.forEach((who, i) => {
          who.slot = slot;
          who.lane = lane(i);
        });
        slot++;
      }
    }
  } else {
    let slot = 0;
    for (const group of [li, zhou]) {
      group.forEach((who, i) => {
        who.slot = slot + Math.floor(i / 2);
        who.lane = lane(i);
      });
      slot += Math.ceil(group.length / 2) + (group === li && zhou.length > 0 && li.length > 0 ? CAMP_GAP_PAIRS : 0);
    }
  }

  // Where the walkers stand in the plaza, and where everybody else stands by a door.
  const avoid = [lantern, ...cast, ...minders].map((p) => ({ x: p.x, y: p.y }));
  if (line !== null) {
    // Those who come first stand nearest the lantern, so where the camps are apart the camp at the head is the nearer, and where they are together the two are mixed.
    const spots = plazaSpots(plaza, avoid, lantern, new Rng(seed, "plaza"), walkers.length);
    const byArrival = [...walkers].sort((x, y) => x.slot - y.slot || x.lane - y.lane);
    byArrival.forEach((who, i) => {
      who.spot = spots[i] ?? spots[i % Math.max(1, spots.length)] ?? { x: lantern.x, y: lantern.y + 1.2 * CELL_DEPTH };
      who.face = "up";
    });
  }
  const home = new Rng(seed, "homes");
  const taken = new Set<string>();
  for (const district of districts) {
    const mine = bearers.filter((b) => b.district === district.id && b.role === "stay");
    if (mine.length === 0) continue;
    const cells: Array<{ x: number; y: number; weight: number }> = [];
    for (let y = district.door[1] - 4; y <= district.door[1] + 4; y++) {
      for (let x = district.door[0] - 5; x <= district.door[0] + 5; x++) {
        const weight = standable(scene, x, y);
        if (weight === 0) continue;
        const centre = toWorld(x + 0.5, y + 0.5);
        if (line !== null && line.distance(centre) < 0.9 * CELL_DEPTH) continue;
        cells.push({ x, y, weight });
      }
    }
    // The cells nearest the door and the street first, in an order that is shuffled within the same distance.
    const ranked = home.shuffle(cells).sort((a, b) => Math.hypot(a.x - district.door[0], a.y - district.door[1]) / a.weight - Math.hypot(b.x - district.door[0], b.y - district.door[1]) / b.weight);
    mine.forEach((who, i) => {
      const cell = ranked[i % Math.max(1, ranked.length)] ?? { x: district.door[0], y: district.door[1] + 1 };
      const key = `${cell.x},${cell.y}`;
      const crowd = taken.has(key) ? 0.28 : 0.12;
      taken.add(key);
      who.spot = toWorld(cell.x + 0.5 + home.range(-crowd, crowd) * 2, cell.y + 0.5 + home.range(-crowd, crowd) * 2);
      if (line === null) who.face = (["down", "down", "left", "right"] as const)[home.int(4)] ?? "down";
      else {
        const at = line.at(line.along(who.spot));
        who.face = chooseDir(at.x - who.spot.x, at.y - who.spot.y, "down");
      }
    });
  }
  return {
    route,
    together: festival.together,
    seed,
    line,
    headStart,
    delay,
    lead,
    bearers,
    cast,
    named,
    lighters,
    speaker: festival.speaker,
    performer: festival.programme[0]?.npc ?? "",
    speaks: festival.speaker !== "" && festival.words !== null,
    crowd,
    lamps,
    minders,
    market: marketOf(scene),
    manager,
    lantern,
    plaza,
    mood,
  };
}

// --- Where each of them is at a time -------------------------------------------------------------------------------------

/** One person at one moment of the night. */
export interface Walk {
  /** Whether they are on the map: a walker that has not come into the line yet is not. */
  visible: boolean;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  /** The ground covered since they came onto the map, in pixels, which sets the frame of their stride. */
  walked: number;
}

/** Where the head of the parade is `seconds` into the night, in pixels along the line. */
export const headAt = (plan: Plan, seconds: number): number => plan.headStart + WALK_PX_S * seconds;

/** Where a person is `seconds` into the night. */
export function walkOf(plan: Plan, who: Bearer, seconds: number): Walk {
  if (who.role === "stay" || plan.line === null) return { visible: true, x: who.spot.x, y: who.spot.y, dir: who.face, moving: false, walked: 0 };
  const line = plan.line;
  const along = headAt(plan, seconds) - plan.lead - who.slot * PAIR_GAP_PX - who.stagger;
  if (along < 0) return { visible: false, x: 0, y: 0, dir: "right", moving: false, walked: 0 };
  const lane = who.lane * LANE_PX;
  const on = line.at(Math.min(along, line.length));
  const x = on.x - on.ty * lane;
  const y = on.y + on.tx * lane;
  if (along < line.length) {
    return { visible: true, x, y, dir: chooseDir(on.tx, on.ty, "right"), moving: true, walked: along };
  }
  // In the plaza: a straight walk from the end of the line to the spot, and then standing there.
  const to = who.spot;
  const distance = Math.hypot(to.x - x, to.y - y);
  const gone = along - line.length;
  if (gone >= distance) return { visible: true, x: to.x, y: to.y, dir: "up", moving: false, walked: along };
  const f = distance <= 0 ? 1 : gone / distance;
  return { visible: true, x: x + (to.x - x) * f, y: y + (to.y - y) * f, dir: chooseDir(to.x - x, to.y - y, "up"), moving: true, walked: along };
}

/** How long a way of points is, in pixels. */
const lengthOf = (way: readonly Pt[]): number => way.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - (way[i - 1] as Pt).x, p.y - (way[i - 1] as Pt).y)), 0);

/** Where one of the cast is `seconds` into the night: where they stand, or on their way at the head of the parade. */
export function actorAt(plan: Plan, who: Actor, seconds: number): Walk {
  const march = who.march;
  const line = plan.line;
  if (march === null || line === null) return { visible: true, x: who.x, y: who.y, dir: who.dir, moving: false, walked: 0 };
  const along = headAt(plan, seconds) - march.behind;
  if (along < 0) return { visible: false, x: 0, y: 0, dir: "right", moving: false, walked: 0 };
  if (along < line.length) {
    const on = line.at(along);
    return { visible: true, x: on.x, y: on.y, dir: chooseDir(on.tx, on.ty, "right"), moving: true, walked: along };
  }
  let gone = along - line.length;
  for (let i = 1; i < march.way.length; i++) {
    const a = march.way[i - 1] as Pt;
    const b = march.way[i] as Pt;
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    if (gone < span) {
      const f = gone / span;
      return { visible: true, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dir: chooseDir(b.x - a.x, b.y - a.y, "up"), moving: true, walked: along };
    }
    gone -= span;
  }
  return { visible: true, x: who.x, y: who.y, dir: who.dir, moving: false, walked: along };
}

/**
 * The second at which the head of the parade has come to its place in the plaza: the one who leads, or the watchman alone at the head, or where
 * nobody is there the first of those who walk, has walked the line and the way from the end of it to where they stand. 0 where nobody walks. The
 * camera comes to the plaza for it, and the lantern is lit after it.
 */
export function headArrives(plan: Plan): number {
  const line = plan.line;
  if (line === null) return 0;
  const head = plan.cast.find((a) => a.march !== null && a.march.behind === 0);
  if (head?.march) return (line.length + lengthOf(head.march.way) - plan.headStart) / WALK_PX_S;
  const first = plan.bearers.filter((b) => b.role === "march").sort((a, b) => a.slot - b.slot || a.lane - b.lane)[0];
  if (first === undefined) return (line.length - plan.headStart) / WALK_PX_S;
  const end = line.at(line.length);
  const lane = first.lane * LANE_PX;
  const walk = Math.hypot(first.spot.x - (end.x - end.ty * lane), first.spot.y - (end.y + end.tx * lane));
  return (line.length + walk + plan.lead + first.slot * PAIR_GAP_PX + first.stagger - plan.headStart) / WALK_PX_S;
}

/**
 * How far the nearest of those who walk the parade is from a point of the map, in cells, and on which side of the point (-1 on its left, 1 on its right, 0
 * where it is within a cell of it in the way across): what the sound of the parade is set by. Null where nobody walks, or nobody is on the map yet.
 */
export function nearestWalker(plan: Plan, seconds: number, at: Pt): { cells: number; side: -1 | 0 | 1 } | null {
  let best: { cells: number; side: -1 | 0 | 1 } | null = null;
  const walks = [
    ...plan.cast.filter((a) => a.march !== null).map((a) => actorAt(plan, a, seconds)),
    ...plan.bearers.filter((b) => b.role === "march").map((b) => walkOf(plan, b, seconds)),
  ];
  for (const walk of walks) {
    if (!walk.visible) continue;
    const dx = walk.x - at.x;
    const cells = Math.hypot(dx, walk.y - at.y) / CELL;
    if (best === null || cells < best.cells) best = { cells, side: dx < -CELL ? -1 : dx > CELL ? 1 : 0 };
  }
  return best;
}

// --- The river ---------------------------------------------------------------------------------------------------------

export interface RiverLantern {
  /** Across the river, from 0 (the west bank) to 4 (the east bank), and where along it the lantern is at second 0, as a share of its length. */
  across: number;
  start: number;
  /** Pixels a second downstream, and the sway across it. */
  drift: number;
  sway: number;
  phase: number;
  scale: number;
  glow: Glow;
}

/** How many lanterns the river carries: a few when there is no parade, and more with more people. */
export function riverCount(route: Festival["route"], bearers: number, mood: Mood): number {
  if (route === "none") return Math.max(4, Math.round(6 * mood.river));
  return Math.min(60, Math.round((12 + bearers * 0.4) * mood.river));
}

export function riverLanterns(count: number, seed: number): RiverLantern[] {
  const rng = new Rng(seed, "river");
  const glows: readonly Glow[] = ["gold", "gold", "red", "gold", "blue"];
  return Array.from({ length: count }, () => ({
    across: rng.range(0.4, 3.6),
    start: rng.next(),
    drift: rng.range(5, 9),
    sway: rng.range(0.15, 0.4),
    phase: rng.range(0, Math.PI * 2),
    scale: rng.range(0.85, 1.15),
    glow: rng.pick(glows) ?? "gold",
  }));
}

/** Where a lantern of the river is `seconds` into the night: in pixels of the map, over the water of the row it has come to. */
export function riverAt(l: RiverLantern, seconds: number, bed: RiverBed): Pt {
  const length = Math.max(1, (bed.length - 1.5) * CELL_DEPTH);
  const along = (((l.start * length + l.drift * seconds) % length) + length) % length;
  const y = 0.75 * CELL_DEPTH + along;
  const [first, last] = bed[Math.min(bed.length - 1, Math.max(0, Math.floor(y / CELL_DEPTH)))] ?? [0, 0];
  const width = last - first + 1;
  // the sway stays inside the water: it is at most a quarter of a cell either side of where the lantern is across
  const x = (first + (l.across / 4) * width) * CELL + Math.sin(seconds * 0.6 + l.phase) * Math.min(l.sway, 0.25) * CELL;
  return { x, y };
}

// --- The storyteller ---------------------------------------------------------------------------------------------------

export interface StoryScene {
  teller: Standing;
  listeners: Array<{ x: number; y: number; dir: Dir; kind: Kind; phase: number }>;
}

/**
 * How far from the route of the parade, in cells, the storyteller and the ring of listeners stay at least. The lawn is four cells deep between the walls
 * of the teahouse yard and the main street, and the head of the parade ends at the corner of it, so this is about as much as it can be.
 */
export const STORY_CLEAR_CELLS = 2.2;

/** Where the storyteller stands: on the lawn beside the teahouse, far enough north of the main street where the parade walks that the ring of listeners does not meet it. */
export function storyCentre(scene: Scene): Pt {
  const door = anchorsOf(scene).teahouse;
  return toWorld(door[0] + 5.8, door[1] - 2.1);
}

/**
 * The scene of the hidden ending: a storyteller on the lawn beside the teahouse and the listeners round them in a ring that is open at the back, the
 * children at the front, where they do not hide the teller from the camera.
 */
export function storyScene(scene: Scene, seed: number): StoryScene {
  const rng = new Rng(seed, "story");
  const centre = storyCentre(scene);
  const listeners: StoryScene["listeners"] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    // A half ring from the east of the teller through the south to the west of them.
    const angle = Math.PI * (0.06 + (0.88 * i) / (count - 1)) + rng.range(-0.05, 0.05);
    const front = Math.abs(angle - Math.PI / 2) < 0.26 * Math.PI;
    const radius = (0.95 + rng.range(-0.06, 0.1) + (i % 2) * 0.12) * CELL;
    const x = centre.x + Math.cos(angle) * radius * 1.25;
    const y = centre.y + Math.sin(angle) * radius * 0.5 + 0.1 * CELL_DEPTH;
    const dir: Dir = chooseDir(centre.x - x, centre.y - y, "up");
    const adult = kindFor(rng);
    listeners.push({ x, y, dir, kind: front ? "child" : adult === "child" ? "townswoman" : adult, phase: rng.next() });
  }
  return { teller: { id: "teller", x: centre.x, y: centre.y, dir: "down" }, listeners };
}
