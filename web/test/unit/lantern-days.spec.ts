import { test, expect } from "@playwright/test";
import { fromPreview } from "../../src/page/preview-bookmark.ts";
import { activities, at, atBell, beginDays, bell, gone, nextRoute, outcome, paid, places, resumeDays, routes, stepDays,
  takenAt, type LanternDays, type Move } from "../../src/page/lantern-days.ts";

function play(s: LanternDays, ...moves: Move[]) {
  for (const move of moves) {
    const next = stepDays(s, move);
    expect(next, `${s.stage} at ${s.time}: ${move}`).not.toBe(s);
    const raw = JSON.stringify({ route: next.route, moves: next.moves });
    expect(resumeDays(raw)).toEqual(next);
    s = next;
  }
  return s;
}

test("a gong, a removal and a discovery are distinct, and a missing sighting stays missing", () => {
  for (const route of routes) {
    const start = beginDays(route);
    expect(stepDays(start, "delivery")).toBe(start);
    const evening = play(start, "bamboo", "wood", "delivery", "light", "examine", "closing", "horse");
    expect(stepDays(evening, "ask")).toBe(evening);
    const post = play(evening, "lock", "gong");
    expect(post.time).toBe(bell);
    expect(gone(post)).toBe(false);
    expect(takenAt(route)).toBeGreaterThan(bell);
    expect(takenAt(route)).toBeLessThan(at(3, 0));
    expect(stepDays(post, "inspect")).toBe(post);
    const morning = play(post, "dawn", "inspect", "cloth");
    expect(stepDays(morning, "quote-cloth")).toBe(morning);
    const paired = play(morning, "quote-horse", "back", "ask", "quote-cloth", "visit");
    expect(paired.asked).toEqual(["cloth"]);
    expect(paired.seen).toEqual(["horse"]);
    expect(atBell(paired)).toBeNull();
    const visits = play(paired, "carpenter", "granny");
    const expected = route === "apprentice" ? "shitou" : route === "child" ? "afu" : "both";
    expect(atBell(visits)).toBe(expected);
    expect(atBell(play(paired, "granny", "carpenter"))).toBe(expected);
    const work = play(visits, expected === "both" ? "afu" : "both", "back", expected, "clear", "promise");
    expect(stepDays(work, "room")).toBe(work);
    const heard = play(work, "watch");
    const where = places[routes.indexOf(route)]!;
    const miss = places[(routes.indexOf(route) + 1) % 4]!;
    const tried = play(heard, miss);
    expect(tried.found).toBeNull();
    expect(tried.time).toBe(at(4, 17, 30));
    const found = play(tried, where);
    expect(found.found).toBe(where);
    expect(found.time).toBe(at(4, 19));
    expect(outcome(play(found, "answer", "identify", "back", "object", "back", "report", "honour", "parade"))).toBe("original");
  }
});

test("a late visit really uses the hours set aside for making a second lantern and entering Li Er", () => {
  const work = play(beginDays("maker"), "wood", "bamboo", "reserve", "delivery", "light", "examine", "closing", "lock", "gong",
    "dawn", "inspect", "tassel", "ask", "quote-tassel", "visit", "granny", "carpenter", "both", "defer", "promise");
  expect(activities(work).some(a => a.id === "hands")).toBe(false);
  const start = play(work, "stock", "order");
  const rush = play(start, "watch", "loft", "answer", "report", "honour");
  expect(stepDays(rush, "finish")).toBe(rush);
  const both = play(start, "hands", "tea", "watch", "loft", "answer", "report", "honour", "finish", "parade");
  expect([outcome(both), paid(both)]).toEqual(["both", "kept"]);
  const spare = play(start, "answer", "report", "finish", "parade");
  expect([outcome(spare), paid(spare)]).toEqual(["spare", "broken"]);
  expect(outcome(play(work, "answer", "report", "parade"))).toBe("neither");
});

test("a forged or truncated bookmark cannot award a lantern or read a later testimony", () => {
  for (const moves of [["dawn"], ["store"], ["watch"], ["finish"], ["quote-lamp"], ["toString"], [{}]]) {
    expect(resumeDays(JSON.stringify({ route: "maker", moves }))).toBeNull();
  }
  expect(resumeDays("{")).toBeNull();
  expect(resumeDays(JSON.stringify({ route: "clerk", found: "store", moves: [] }))?.found).toBeNull();
  expect(new Set(routes.map(nextRoute)).size).toBe(4);
});

test("old bookmarks keep the missed clue, testimony, order of visits and original search", () => {
  for (const night of ["child", "apprentice"] as const) {
    const base = { lamp: true, seen: ["cloth"], selected: "horse", asked: true, quote: "horse", firstVisit: "granny",
      granny: true, carpenter: true, night };
    const read = (values: object) => fromPreview(JSON.stringify({ ...base, ...values }));
    const morning = read({ stage: "morning" })!;
    expect(morning).toMatchObject({ seen: ["cloth"], asked: ["horse"], paired: true });
    expect(morning.moves).not.toContain("lock");
    const wrong = read({ stage: "accounts", alibi: "both" })!;
    expect(wrong).toMatchObject({ stage: "visits", doubt: "alibi" });
    expect(wrong.moves.indexOf("granny")).toBeLessThan(wrong.moves.indexOf("carpenter"));
    expect(read({ stage: "search", alibi: "both" })).toBeNull();
    expect(read({ stage: "search", granny: false })).toBeNull();
    const destination = night === "child" ? "bank" : "room";
    const found = read({ stage: "reply", destination, doubt: "identify" })!;
    expect(found).toMatchObject({ stage: "reply", found: destination, doubt: "identify" });
    expect(resumeDays(JSON.stringify(found))).toEqual(found);
    expect(read({ stage: "ending", destination: "remake" })!.found).toBeNull();
    expect(outcome(read({ stage: "ending", destination: "remake" })!)).toBe("spare");
    expect(outcome(read({ stage: "ending", destination })!)).toBe("original");
    expect(read({ stage: "ending", destination, quote: "lamp" })).toBeNull();
  }
  expect(fromPreview("bad")).toBeNull();
  expect(fromPreview(JSON.stringify({ stage: "ending", lamp: true, seen: ["door"] }))).toBeNull();
});
