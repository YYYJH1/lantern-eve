import { expect, test } from "@playwright/test";
import type { Festival } from "../../src/page/ending.ts";
import { CELL, CELL_DEPTH } from "../../src/page/map/geometry.ts";
import {
  actorAt,
  buildPlan,
  canStand,
  GONG_BEHIND_PX,
  HEAD_GAP_PX,
  headArrives,
  headAt,
  LI_HOUSE,
  MEET,
  type Part,
  type Plan,
  type Pt,
  STALLS_SECONDS,
  stallStands,
  underLeaves,
  toWorld,
  WALK_PX_S,
  walkOf,
  ZHOU_HOUSE,
} from "../../src/page/festival/plan.ts";
import { Rng } from "../../src/page/festival/rng.ts";
import { TOWN_SCENE } from "../support/town-scene.ts";

// What the manager gave away is what the town sees: each of the twenty once, with the first of their parts, nobody on another, on the lantern, in the
// water or in a building, and nobody standing in the way of the parade, in any combination.

const SCENE = TOWN_SCENE;
const CAST = SCENE.cast.map((c) => c.id);
const HEADS = ["li_laotai", "zhou_zhanggui"];
const BEARERS = { p_li_house: 30, p_zhou_house: 26, p_accountant_home: 8, p_carpenter_home: 6, p_xiaoman_home: 4, p_he_home: 10 };
const PLACES: Record<string, string> = {
  li_laotai: "p_li_house", li_da: "p_workshop", li_er: "p_market", shitou: "p_li_house", li_xiaomei: "p_li_house",
  zhou_zhanggui: "p_zhou_house", zhou_niangzi: "p_zhou_house", zhou_dalang: "p_tavern", zhou_erlang: "p_zhou_house", zhou_huoji: "p_teahouse",
  cha_laoban: "p_teahouse", sishu_xiansheng: "p_school", old_he: "p_he_home", zuzhang: "p_clan_hall", zhangfang: "p_accountant_home",
  miaozhu: "p_temple_lane", xiao_man: "p_xiaoman_home", gengfu: "p_watch_post", mujiang: "p_carpenter_home", zhadeng_shifu: "p_workshop",
};
const NAMED: Festival["named"] = CAST.map((npc) => ({ npc, place: PLACES[npc] ?? "p_market" }));

const night = (over: Partial<Festival> = {}): Festival => ({
  route: "bridge",
  together: true,
  lighter: HEADS,
  bearers: BEARERS,
  named: NAMED,
  given: false,
  beside: [],
  leader: "",
  gong: "",
  speaker: "",
  words: null,
  stalls: [],
  programme: [],
  slighted: "",
  ...over,
});

/** The leader, the watchman behind, a lighter with the heads beside, a speaker, six stalls and five acts, each another person. */
const EVERYTHING: Partial<Festival> = {
  given: true,
  lighter: ["li_er"],
  beside: HEADS,
  leader: "zuzhang",
  gong: "gengfu",
  speaker: "sishu_xiansheng",
  words: { zh: "灯会年年好。", en: "Good lanterns every year." },
  stalls: [
    { npc: "cha_laoban", row: "front" },
    { npc: "zhou_zhanggui", row: "front" },
    { npc: "zhou_niangzi", row: "back" },
    { npc: "zhangfang", row: "back" },
    { npc: "miaozhu", row: "back" },
    { npc: "old_he", row: "back" },
  ],
  programme: [
    { npc: "shitou", slot: 1 },
    { npc: "li_xiaomei", slot: 2 },
    { npc: "zhou_erlang", slot: 3 },
    { npc: "xiao_man", slot: 4 },
    { npc: "mujiang", slot: 5 },
  ],
};

const ground = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, (a.y - b.y) * (CELL / CELL_DEPTH));

/** What is wrong with where the people of a plan stand: nothing, in a good plan. */
function faults(plan: Plan): string[] {
  const out: string[] = [];
  const ids = plan.cast.map((a) => a.id);
  if (ids.length !== CAST.length || new Set(ids).size !== CAST.length) out.push(`cast is ${ids.length} of ${CAST.length}: ${CAST.filter((id) => !ids.includes(id))}`);
  const all: Array<Pt & { id: string }> = [...plan.cast, ...plan.minders, plan.manager];
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) if (ground(a, b) < 0.7 * CELL) out.push(`${a.id} is on ${b.id} (${(ground(a, b) / CELL).toFixed(2)})`);
    if (!canStand(SCENE, a)) out.push(`${a.id} stands in water or a building at ${(a.x / CELL).toFixed(1)},${(a.y / CELL_DEPTH).toFixed(1)}`);
    if (ground(a, plan.lantern) < 0.9 * CELL) out.push(`${a.id} is on the lantern`);
    if (plan.line !== null && plan.line.distance(a) < 0.9 * CELL_DEPTH) out.push(`${a.id} stands in the way at ${(a.x / CELL).toFixed(1)},${(a.y / CELL_DEPTH).toFixed(1)}`);
  }
  return out;
}

const plan = (over: Partial<Festival> = {}): Plan => buildPlan(night(over), SCENE, 1805, "ending_full");
const partOf = (p: Plan, id: string): Part | undefined => p.cast.find((a) => a.id === id)?.part;
const at = (p: Plan, id: string) => p.cast.find((a) => a.id === id) as Plan["cast"][number];
const ROUTES = ["bridge", "lane"] as const;

test.describe("the parts of the night", () => {
  test("has the twenty of the town", () => {
    expect(CAST).toHaveLength(20);
  });

  for (const route of ROUTES) {
    test(`by the ${route}: every one of the twenty once, standing clear, with nothing given and with everything given`, () => {
      for (const over of [{}, EVERYTHING]) {
        const p = plan({ route, ...over });
        expect(faults(p)).toEqual([]);
      }
    });

    test(`by the ${route}: any of the twenty as the leader, as the lighter, as the speaker, on the programme or at a stall, alone and all at once`, () => {
      for (const id of CAST) {
        const beside = HEADS.filter((head) => head !== id);
        const alone: Array<[string, Partial<Festival>]> = [
          ["leader", { leader: id, gong: id === "gengfu" ? "" : "gengfu" }],
          ["lighter", { given: true, lighter: [id], beside }],
          ["speaker", { speaker: id }],
          ["programme", { programme: [{ npc: id, slot: 1 }] }],
          ["front stall", { stalls: [{ npc: id, row: "front" }] }],
          ["back stall", { stalls: [{ npc: id, row: "back" }] }],
        ];
        for (const [name, over] of alone) expect(faults(plan({ route, ...over })), `${id} as ${name}`).toEqual([]);
        const all = plan({
          route,
          given: true,
          lighter: [id],
          beside,
          leader: id,
          gong: id === "gengfu" ? "" : "gengfu",
          speaker: id,
          programme: [{ npc: id, slot: 1 }],
          stalls: [{ npc: id, row: "front" }],
        });
        expect(faults(all), `${id} with every part`).toEqual([]);
        expect(partOf(all, id), id).toBe("lighter");
      }
    });
  }

  test("stands clear in any mix of parts, whoever holds them", () => {
    const rng = new Rng(7, "mixes");
    const some = (n: number): string[] => rng.shuffle([...CAST]).slice(0, n);
    for (let i = 0; i < 400; i++) {
      const [leader = "", lighter = "", speaker = ""] = some(3);
      const stalls = some(rng.int(7)).map((npc, k) => ({ npc, row: k < 2 ? ("front" as const) : ("back" as const) }));
      const programme = some(rng.int(6)).map((npc, k) => ({ npc, slot: k + 1 }));
      const route = ROUTES[i % 2] as "bridge" | "lane";
      const given = rng.next() < 0.5;
      const over: Partial<Festival> = {
        route,
        given,
        lighter: given ? [lighter] : i % 3 === 0 ? HEADS : ["zuzhang"],
        beside: given ? HEADS.filter((head) => head !== lighter) : [],
        leader: rng.next() < 0.5 ? leader : "gengfu",
        speaker: rng.next() < 0.5 ? speaker : "",
        stalls,
        programme,
        named: NAMED.map((n) => (n.npc === "li_xiaomei" ? { npc: n.npc, place: "p_bridge", spot: "west" as const } : n.npc === "zhou_erlang" ? { npc: n.npc, place: "p_bridge", spot: "east" as const } : n)),
      };
      over.gong = over.leader === "gengfu" ? "" : "gengfu";
      expect(faults(plan(over)), JSON.stringify(over)).toEqual([]);
    }
  });

  test("draws a person with the first of their parts and lets them do the others from there", () => {
    const p = plan({ ...EVERYTHING, leader: "li_er", speaker: "li_er", programme: [{ npc: "li_er", slot: 1 }], stalls: [{ npc: "li_er", row: "front" }] });
    expect(partOf(p, "li_er")).toBe("lighter");
    expect(p.speaker).toBe("li_er");
    expect(p.performer).toBe("li_er");
    // the leader who lights the lantern walks at the head and goes to the lantern
    const lit = at(p, "li_er");
    expect(lit.march?.behind).toBe(0);
    expect(lit.march?.way.at(-1)).toEqual({ x: lit.x, y: lit.y });
    expect(ground(lit, p.lantern)).toBeCloseTo(1.2 * CELL, 6);
    // the watchman, with the gong, walks a step behind
    expect(at(p, "gengfu").march?.behind).toBe(GONG_BEHIND_PX);
    expect(p.lead).toBe(HEAD_GAP_PX + GONG_BEHIND_PX);
  });

  test("has one of the heads on each side of the lantern, and the lighter who is neither between them", () => {
    const given = plan({ given: true, lighter: ["li_er"], beside: HEADS });
    expect(at(given, "li_er").x).toBeLessThan(given.lantern.x);
    expect(at(given, "li_laotai").x).toBeLessThan(at(given, "li_er").x);
    expect(at(given, "zhou_zhanggui").x).toBeGreaterThan(given.lantern.x);
    expect(partOf(given, "li_laotai")).toBe("beside");
    for (const head of HEADS) {
      const other = HEADS.find((h) => h !== head) as string;
      const p = plan({ given: true, lighter: [head], beside: [other] });
      expect(at(p, head).x).toBeLessThan(p.lantern.x);
      expect(at(p, other).x).toBeGreaterThan(p.lantern.x);
      expect(at(p, other).dir).toBe("left");
      expect(faults(p)).toEqual([]);
    }
  });

  test("puts the programme in front of the hall on the side away from the crowd, in the order of its numbers", () => {
    for (const route of ROUTES) {
      const p = plan({ route, programme: EVERYTHING.programme });
      const xs = (EVERYTHING.programme ?? []).map(({ npc }) => at(p, npc).x);
      const side = route === "lane" ? -1 : 1;
      for (const [i, x] of xs.entries()) {
        expect((x - p.lantern.x) * side).toBeGreaterThan(CELL);
        if (i > 0 && i < 4) expect((x - (xs[i - 1] as number)) * side).toBeGreaterThan(0);
      }
      expect(p.performer).toBe("shitou");
    }
  });

  test("puts each holder beside a stall, two to a stall of the back row where there are more than two, and lights each stall that was given", () => {
    const stalls = EVERYTHING.stalls ?? [];
    const stands = stallStands(stalls, SCENE);
    expect(stands.map((s) => `${s.npc}:${(s.at.x / CELL).toFixed(1)},${(s.at.y / CELL_DEPTH).toFixed(1)}`)).toEqual([
      "cha_laoban:15.5,19.5",
      "zhou_zhanggui:22.5,19.5",
      "zhou_niangzi:15.5,22.5",
      "zhangfang:22.5,22.5",
      "miaozhu:18.5,21.5",
      "old_he:19.5,22.5",
    ]);
    // a willow hangs over that end of the third stall: its second holder stands a row back, and nobody at a stall is under the leaves
    expect(underLeaves(SCENE, { x: 18.5 * CELL, y: 22.5 * CELL_DEPTH })).toBe(true);
    expect(stands.filter((s) => underLeaves(SCENE, s.at))).toEqual([]);
    const p = plan({ stalls, lighter: ["zuzhang"] });
    expect(p.lamps).toHaveLength(4);
    expect(p.minders).toEqual([]);
    for (const { npc, at: stand } of stands) expect(at(p, npc)).toMatchObject({ part: "stall", x: stand.x, y: stand.y });
    expect(plan({ stalls: [{ npc: "li_er", row: "back" }, { npc: "old_he", row: "back" }] }).lamps).toHaveLength(2);
    // a holder who is somewhere else: a passer-by minds the stall, and the lamp burns all the same
    const away = plan({ lighter: ["zuzhang"], stalls: [{ npc: "zhou_zhanggui", row: "front" }], leader: "zhou_zhanggui", gong: "gengfu" });
    expect(partOf(away, "zhou_zhanggui")).toBe("leader");
    expect(away.lamps).toHaveLength(1);
    expect(away.minders).toHaveLength(1);
    expect(away.minders[0]).toMatchObject({ x: stallStands([{ npc: "zhou_zhanggui", row: "front" }], SCENE)[0]?.at.x });
  });

  test("stands the person bound for an end of the bridge there, clear of the way and of the manager", () => {
    for (const route of ROUTES) {
      const named = NAMED.map((n) => (n.npc === "li_xiaomei" ? { npc: n.npc, place: "p_bridge", spot: "west" as const } : n.npc === "zhou_erlang" ? { npc: n.npc, place: "p_bridge", spot: "east" as const } : n));
      const p = plan({ route, named });
      expect(at(p, "li_xiaomei").x / CELL).toBeLessThan(24);
      expect(at(p, "zhou_erlang").x / CELL).toBeGreaterThan(30);
      for (const id of ["li_xiaomei", "zhou_erlang"]) {
        expect(at(p, id).part).toBe("named");
        expect(Math.abs(at(p, id).y / CELL_DEPTH - 15.45)).toBeGreaterThanOrEqual(0.9);
        expect(ground(at(p, id), p.manager)).toBeGreaterThanOrEqual(0.7 * CELL);
      }
      expect(faults(p)).toEqual([]);
    }
  });

  test("walks the leader with the first lantern in the colour of their family, ahead of the first pair, and the watchman alone where nobody else leads", () => {
    const colours = { zuzhang: "gold", li_laotai: "blue", zhou_zhanggui: "red" } as const;
    for (const [id, colour] of Object.entries(colours)) {
      const p = plan({ leader: id, gong: "gengfu" });
      expect(at(p, id).march).toMatchObject({ behind: 0, lantern: colour });
      expect(at(p, "gengfu").march).toMatchObject({ behind: GONG_BEHIND_PX, lantern: null });
      const seconds = 12;
      const head = actorAt(p, at(p, id), seconds);
      for (const b of p.bearers.filter((x) => x.role === "march")) {
        const w = walkOf(p, b, seconds);
        if (w.visible) expect(w.x).toBeLessThan(head.x);
      }
    }
    for (const over of [{ leader: "gengfu" }, { gong: "gengfu" }]) {
      const p = plan(over);
      expect(at(p, "gengfu").march).toMatchObject({ behind: 0, lantern: null });
      expect(p.cast.filter((a) => a.march !== null)).toHaveLength(1);
      expect(p.lead).toBe(HEAD_GAP_PX);
    }
    expect(plan().cast.filter((a) => a.march !== null)).toHaveLength(0);
    expect(plan().lead).toBe(0);
  });

  test("never walks a person of the head through the lantern, and the head gets to where it stands when headArrives says", () => {
    for (const route of ROUTES) {
      for (const id of ["li_laotai", "li_er", "zuzhang"]) {
        for (const given of [true, false]) {
          const p = plan({ route, leader: id, gong: "gengfu", given, lighter: given ? [id] : HEADS, beside: given ? HEADS.filter((h) => h !== id) : [] });
          const arrives = headArrives(p);
          expect(arrives).toBeGreaterThan(20);
          expect(arrives).toBeLessThan(55);
          for (const who of p.cast.filter((a) => a.march !== null)) {
            for (let s = 0; s <= arrives + 6; s += 0.1) {
              const w = actorAt(p, who, s);
              if (w.visible) expect(ground(w, p.lantern), `${who.id} at ${s.toFixed(1)}`).toBeGreaterThan(0.6 * CELL);
            }
            expect(actorAt(p, who, arrives + 6)).toMatchObject({ x: who.x, y: who.y, moving: false });
          }
          const head = p.cast.find((a) => a.march?.behind === 0) as Plan["cast"][number];
          expect(actorAt(p, head, arrives - 0.1).moving).toBe(true);
          expect(actorAt(p, head, arrives + 0.01).moving).toBe(false);
        }
      }
    }
  });

  test("sets out later when the night looks at the stalls first, so that the head is met where it is met without them", () => {
    for (const route of ROUTES) {
      const without = plan({ route, leader: "gengfu" });
      const stalls = plan({ route, leader: "gengfu", stalls: [{ npc: "li_er", row: "front" }] });
      expect(without.delay).toBe(0);
      expect(stalls.delay).toBe(STALLS_SECONDS);
      const meet = MEET[route];
      const point = toWorld(meet.at[0], meet.at[1]);
      expect(headAt(stalls, meet.seconds + STALLS_SECONDS)).toBeCloseTo(headAt(without, meet.seconds), 6);
      expect(without.line?.at(headAt(without, meet.seconds)).x).toBeCloseTo(point.x, 6);
      expect(headAt(without, 1) - headAt(without, 0)).toBeCloseTo(WALK_PX_S, 6);
    }
    expect(plan({ route: "none", lighter: [], stalls: [{ npc: "li_er", row: "front" }] }).delay).toBe(0);
  });

  test("keeps the house of a slighted family at its own door with its lanterns, and everything else as it was", () => {
    for (const [family, house] of [["fam_li", LI_HOUSE], ["fam_zhou", ZHOU_HOUSE]] as const) {
      for (const route of ROUTES) {
        const plain = plan({ route });
        const slighted = plan({ route, slighted: family });
        expect(slighted.bearers.filter((b) => b.district === house && b.role === "march")).toEqual([]);
        expect(plain.bearers.filter((b) => b.district === house && b.role === "march").length).toBeGreaterThan(0);
        expect(slighted.bearers).toHaveLength(plain.bearers.length);
        expect(slighted.bearers.filter((b) => b.district !== house).map((b) => b.role)).toEqual(plain.bearers.filter((b) => b.district !== house).map((b) => b.role));
        expect(slighted.mood).toEqual(plain.mood);
        expect(faults(slighted)).toEqual([]);
      }
    }
  });

  test("where there is no way across nobody walks at the head, and the others stand by their parts", () => {
    const p = plan({ route: "none", lighter: [], leader: "zuzhang", gong: "gengfu", programme: EVERYTHING.programme, stalls: EVERYTHING.stalls });
    expect(p.line).toBeNull();
    expect(p.cast.every((a) => a.march === null)).toBe(true);
    expect(partOf(p, "zuzhang")).toBe("named");
    expect(faults(p)).toEqual([]);
  });
});
