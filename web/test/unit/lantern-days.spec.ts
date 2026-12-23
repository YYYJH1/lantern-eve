import { isDeepStrictEqual } from "node:util";
import { test, expect } from "@playwright/test";
import { fromPreview } from "../../src/page/preview-bookmark.ts";
import { activities, at, atBell, beginDays, bell, bookmarkDays, breaks, canHelp, confessed, dayOf, gone, held, MISSED, nextRoute,
  outcome, paid, places, resumeDays, routes, stepDays, takenAt, unsettled, type LanternDays, type Move, type RecordId,
  type Route } from "../../src/page/lantern-days.ts";

function play(s: LanternDays, ...moves: Move[]) {
  for (const move of moves) {
    const next = stepDays(s, move);
    expect(next, `${s.stage} at ${s.time}: ${move}`).not.toBe(s);
    expect(resumeDays(bookmarkDays(next))).toEqual(next);
    s = next;
  }
  return s;
}

test("a gong, a removal and a discovery are distinct, and a missing sighting stays missing", () => {
  for (const route of routes) {
    const start = beginDays(route, 1);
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
  const work = play(beginDays("maker", 1), "wood", "bamboo", "reserve", "delivery", "light", "examine", "closing", "lock", "gong",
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
  // Each edition keeps its own moves, and a version that is not one is not read at all.
  for (const moves of [["preview"], ["bamboo", "wood", "recall"], ["press"], ["own"]]) {
    expect(resumeDays(JSON.stringify({ version: 2, route: "maker", moves }))).toBeNull();
  }
  expect(resumeDays(JSON.stringify({ version: 2, route: "maker", moves: [] }))?.edition).toBe(2);
  expect(resumeDays(JSON.stringify({ route: "maker", moves: [] }))?.edition).toBe(1);
  expect(resumeDays(JSON.stringify({ version: 3, route: "maker", moves: [] }))).toBeNull();
  expect(beginDays("maker").edition).toBe(2);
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

test("looking again and correcting a mistake do not exhaust a bookmark", () => {
  const start = play(beginDays("child", 1), "wood", "bamboo", "delivery", "light", "examine", "closing");
  const visits = Array.from({ length: 1200 }, (_, i) => i % 2 ? "cloth" as const : "horse" as const);
  const legacy = JSON.stringify({ route: start.route, moves: [...start.moves, ...visits, "horse", "lock"] });
  const end = visits.reduce((s, m) => stepDays(s, m), start);
  expect(end.moves.length).toBeLessThan(16);
  expect(end.seen).toEqual(["horse", "cloth"]);
  const locked = play(end, "horse", "lock");
  expect(resumeDays(legacy)).toEqual(locked);
  let s = play(locked, "gong", "dawn", "inspect", "tassel", "ask");
  for (let i = 0; i < 600; i++) {
    for (const m of ["horse", "tassel", "quote-cloth", "back"] as const) s = stepDays(s, m);
  }
  expect(s.asked).toEqual(["tassel"]);
  expect(s.time).toBe(at(3, 8, 30));
  expect(s.moves.length).toBeLessThan(24);
  expect(play(s, "quote-lamp", "back", "quote-tassel", "visit").stage).toBe("visits");
});

test("the afternoon funds one favour and only a recovered lantern has a time to check", () => {
  for (const [i, route] of routes.entries()) for (const errand of ["register", "arrange", "reserve"] as const) {
    const prep = play(beginDays(route, 1), "wood", "bamboo", errand);
    for (const other of ["register", "arrange", "reserve"] as const) expect(stepDays(prep, other)).toBe(prep);
    expect(prep.time).toBe(at(1, 15));
    const work = play(prep, "delivery", "light", "examine", "closing", "cloth", "lock", "gong", "dawn",
      "inspect", "cloth", "quote-cloth", "visit", "granny", "carpenter", atBellForRoute(route), "clear", "promise");
    expect(stepDays(work, "recall")).toBe(work);
    const tea = activities(work).find(a => a.id === "tea")!;
    expect(tea.end - tea.start).toBe(errand === "arrange" ? 0 : 60);
    const prepared = play(work, "stock", "order");
    const guess = play(prepared, "watch", places[i]!, "recall");
    const wrong = play(guess, "strike", "back", route === "maker" ? "forty" : "twenty");
    expect(wrong.doubt).toBe("timing");
    expect(wrong.time).toBe(guess.time);
    const fifth = play(wrong, "back", route === "maker" ? "twenty" : "forty", "report");
    const done = play(fifth, "finish");
    expect(done.time).toBe(at(5, 12));
    if (errand === "register") expect(paid(play(done, "honour", "parade"))).toBe("kept");
    else expect(stepDays(done, "honour")).toBe(done);
  }
});

function atBellForRoute(route: LanternDays["route"]) {
  return route === "apprentice" ? "shitou" : route === "child" ? "afu" : "both";
}

/** The place each story's lantern is in, and the two records that break what is said there. */
const where = { apprentice: "room", child: "bank", clerk: "store", maker: "loft" } as const;
const claims: Record<Route, readonly [RecordId, RecordId]> = {
  apprentice: ["watch", "carpenter"], child: ["watch", "granny"], clerk: ["watch", "tea"], maker: ["watch", "lamp"],
};
const press = (...records: RecordId[]) => records.map(r => `press-${r}` as const);

/** The fourth morning. A thorough morning asks about all three things, so that more records are held. */
function fourth(route: Route, night: "gong" | "stall" = "gong", { thorough = false, errand }: { thorough?: boolean; errand?: Move } = {}) {
  const looked: Move[] = thorough ? [] : ["horse"];
  const morning: Move[] = thorough ? ["cloth", "ask", "horse", "ask", "tassel", "ask", "quote-tassel"] : ["horse", "quote-horse"];
  return play(beginDays(route), "bamboo", "wood", ...(errand ? [errand] : []), "delivery", "light", "examine", "closing", ...looked, "lock", night,
    "dawn", "inspect", ...morning, "visit", "granny", "carpenter", atBellForRoute(route), "clear", "promise");
}
/** The hour the search ends, with the questions about to start. */
const found = (route: Route, night: "gong" | "stall" = "gong", ...before: Move[]) =>
  play(fourth(route, night), ...before, "watch", where[route]);
const elsewhere = (route: Route) => places[(places.indexOf(where[route]) + 1) % places.length]!;

test("either order of the two records brings a confession on every route, at no cost", () => {
  for (const route of routes) for (const night of ["gong", "stall"] as const) {
    const start = found(route, night, ...(route === "clerk" && night === "gong" ? ["tea" as const] : []));
    expect([start.stage, start.found, confessed(start)]).toEqual(["confront", where[route], false]);
    expect(breaks[where[route]]).toEqual(claims[route]);
    for (const [one, two] of [claims[route], [claims[route][1], claims[route][0]]] as const) {
      const first = play(start, ...press(one));
      expect([first.stage, first.time, first.hits]).toEqual(["confront", start.time, [one]]);
      expect(stepDays(first, `press-${one}`)).toBe(first);
      const end = play(first, ...press(two));
      expect([end.stage, end.time, end.hits, confessed(end)]).toEqual(["work", start.time, [one, two], true]);
      expect(activities(end).some(a => a.id === "press")).toBe(false);
      expect(stepDays(end, "press")).toBe(end);
    }
  }
});

test("every record that does not fit costs a quarter of an hour, once", () => {
  for (const route of routes) {
    const start = found(route, "gong", "tea");
    const wrong = held(start).filter(r => !claims[route].includes(r));
    expect(wrong.length).toBeGreaterThan(4);
    let s = start;
    for (const [i, record] of wrong.entries()) {
      s = play(s, ...press(record));
      expect([s.stage, s.time, s.misses, s.hits]).toEqual(["confront", start.time + 15 * (i + 1), wrong.slice(0, i + 1), []]);
      expect(stepDays(s, `press-${record}`)).toBe(s);
    }
    // What has failed does not stand in the way of what fits.
    expect(confessed(play(s, ...press(...claims[route])))).toBe(true);
  }
});

test("the notebook lists the teahouse and the watchman first, then the newest, and the lamp last", () => {
  const start = found("maker", "gong", "tea");
  expect(held(start)).toEqual(["tea", "watch", "carpenter", "granny", "gong", "lock", "horse", "lamp"]);
  const thorough = play(fourth("maker", "stall", { thorough: true }), "watch", "loft");
  expect(held(thorough)).toEqual(["tea", "watch", "carpenter", "granny", "tassel", "horse", "cloth", "lock", "lamp"]);
  expect(stepDays(start, "press-cloth")).toBe(start);
});

test("a miss that runs past 19:00 closes the day at the door, and the rest can be had next morning", () => {
  for (const route of routes) {
    let s = play(fourth(route, "stall", { thorough: true }), "watch", where[route]);
    expect([s.stage, s.time]).toEqual(["confront", at(4, 17, 30)]);
    const wrong = held(s).filter(r => !claims[route].includes(r));
    // Six quarters end exactly on 19:00, which is in time.
    s = play(s, ...press(...wrong.slice(0, 6)));
    expect([s.stage, s.time]).toEqual(["confront", at(4, 17, 30) + 6 * MISSED]);
    s = play(s, ...press(wrong[6]!));
    expect([s.stage, s.time, s.misses.length, confessed(s)]).toEqual(["reply", at(4, 19), 7, false]);
    expect(s.notice).toBe(`press-${wrong[6]}`);
    expect(stepDays(s, "own")).toBe(s);
    const morning = play(s, "report");
    expect([morning.stage, morning.time, morning.told]).toEqual(["morning5", at(5, 8), "open"]);
    const end = play(morning, "press", ...press(...claims[route]));
    expect([end.stage, end.time, confessed(end)]).toEqual(["morning5", at(5, 8, 30), true]);
    const done = play(end, "parade");
    expect([done.stage, done.told, confessed(done)]).toEqual(["ending", "open", true]);
  }
});

test("finding the lantern at 19:00 still allows two right answers", () => {
  for (const route of routes) {
    const s = play(fourth(route, "stall"), "watch", elsewhere(route), where[route]);
    expect([s.stage, s.time]).toEqual(["confront", at(4, 19)]);
    const told = play(s, ...press(...claims[route]));
    expect([told.stage, told.time, confessed(told)]).toEqual(["work", at(4, 19), true]);
    expect(play(told, "answer", "own").told).toBe("own");
    expect(play(told, "answer", "report").told).toBe("tell");
    // Leaving instead, the person can still be asked again that evening.
    const back = play(s, "leave", "answer");
    expect(back.stage).toBe("reply");
    expect(play(s, "leave").stage).toBe("work");
    expect(play(s, "leave", "press").stage).toBe("confront");
  }
});

test("the clerk without the teahouse keeper: leave, ask in the morning, finish", () => {
  const start = found("clerk", "gong");
  expect(held(start)).not.toContain("tea");
  expect(stepDays(start, "press-tea")).toBe(start);
  const half = play(start, "press-watch", "leave");
  expect([half.stage, half.time, unsettled(half)]).toEqual(["work", start.time, true]);
  // The keeper can still be asked that afternoon, at the price of an hour.
  expect(confessed(play(half, "tea", "press", "press-tea"))).toBe(true);
  const morning = play(half, "answer", "report");
  expect(activities(morning).map(a => a.id)).toContain("tea");
  const asked = play(morning, "tea");
  expect(asked.time).toBe(at(5, 11));
  const done = play(asked, "press", "press-tea");
  expect([done.stage, done.time, confessed(done)]).toEqual(["morning5", at(5, 11, 30), true]);
  // With tea brought to the workshop, asking takes no time.
  const arranged = play(fourth("clerk", "gong", { errand: "arrange" }), "watch", "store", "press-watch", "leave", "answer", "report", "tea");
  expect(arranged.time).toBe(at(5, 8));
  expect(confessed(play(arranged, "press", "press-tea"))).toBe(true);
  // Without the keeper and without going back, the story stays open to the end.
  const open = play(half, "answer", "report", "parade");
  expect([open.stage, open.told, confessed(open), outcome(open)]).toEqual(["ending", "open", false, "original"]);
});

test("the post and the teahouse open different things", () => {
  for (const route of routes) {
    const locked = play(beginDays(route), "bamboo", "wood", "delivery", "light", "examine", "closing", "lock");
    const post = play(locked, "gong");
    const seat = play(locked, "stall");
    expect([post.stage, post.time, seat.stage, seat.time]).toEqual(["bell", bell, "bell", bell]);
    expect([held(post).includes("gong"), held(post).includes("tea")]).toEqual([true, false]);
    expect([held(seat).includes("gong"), held(seat).includes("tea")]).toEqual([false, true]);
    for (const [night, from] of [["gong", at(4, 13)], ["stall", at(4, 15)]] as const) {
      const work = fourth(route, night);
      expect(activities(work).find(a => a.id === "watch")!.start).toBe(from);
      // The teahouse stays on the list whatever was seen there.
      expect(activities(work).map(a => a.id)).toContain("tea");
      expect(stepDays(work, "recall")).toBe(work);
    }
  }
  const old = play(beginDays("clerk", 1), "bamboo", "wood", "delivery", "light", "examine", "closing", "lock");
  expect(stepDays(old, "stall")).toBe(old);
});

test("leaving and going straight back leaves nothing in the bookmark", () => {
  const start = found("child", "gong");
  const tried = play(start, "press-lamp");
  for (const from of [start, tried]) {
    const left = play(from, "leave");
    expect(left.moves.at(-1)).toBe("leave");
    expect(activities(left).find(a => a.id === "press")).toMatchObject({ start: from.time, end: from.time, late: false });
    expect(play(left, "press")).toEqual(from);
  }
  let s = start;
  for (let i = 0; i < 300; i++) s = stepDays(stepDays(s, "leave"), "press");
  expect(s).toEqual(start);
  // The fifth morning: half an hour to go back, and nothing when it follows leaving.
  const morning = play(start, "leave", "answer", "report");
  const press = activities(morning).find(a => a.id === "press")!;
  expect([press.start, press.end, press.late]).toEqual([at(5, 8), at(5, 8, 30), false]);
  const there = play(morning, "press");
  const left = play(there, "leave");
  expect(activities(left).find(a => a.id === "press")).toMatchObject({ start: at(5, 8, 30), end: at(5, 8, 30) });
  expect(play(left, "press")).toEqual(there);
  // After another errand it is half an hour again.
  const later = play(left, "tea", "press");
  expect(later.time).toBe(at(5, 11, 30));
});

test("the fifth day offers the keeper only while nobody has told", () => {
  const start = found("child", "gong");
  const morning = play(start, "leave", "answer", "report");
  expect(activities(morning).map(a => a.id)).toEqual(["press", "tea", "honour"]);
  const told = play(start, "press-watch", "press-granny", "answer", "own");
  expect(activities(told).map(a => a.id)).toEqual(["honour"]);
  expect(play(morning, "tea", "press").time).toBe(at(5, 11, 30));
});

test("a miss that runs past noon ends the questions on the fifth day", () => {
  const asked = play(found("child", "gong"), "leave", "answer", "report", "tea", "press");
  expect(asked.time).toBe(at(5, 11, 30));
  const wrong = held(asked).filter(r => !claims.child.includes(r));
  // Two quarters end on noon, the third runs past it.
  const late = play(asked, ...press(...wrong.slice(0, 3)));
  expect([late.stage, late.time, late.misses.length]).toEqual(["morning5", at(5, 12), 3]);
  expect(activities(late).find(a => a.id === "press")!.late).toBe(true);
  expect(stepDays(late, "press")).toBe(late);
  expect(play(late, "parade").stage).toBe("ending");
});

test("the answer at the door takes what is true at that hour", () => {
  const missing = play(fourth("clerk"), "answer");
  expect(stepDays(missing, "own")).toBe(missing);
  expect(play(missing, "report").told).toBe("open");
  const open = play(found("clerk", "gong"), "leave", "answer");
  expect(stepDays(open, "own")).toBe(open);
  expect(play(open, "identify", "back", "object", "back", "report").told).toBe("open");
  const told = play(found("maker", "gong"), "press-watch", "press-lamp", "answer");
  expect(stepDays(told, "identify")).toBe(told);
  expect(stepDays(told, "object")).toBe(told);
  expect(play(told, "own").told).toBe("own");
  expect(play(told, "report").told).toBe("tell");
});

test("the maker asks for help for as long as the ribs can still be bound", () => {
  const work = fourth("child");
  expect(canHelp(work)).toBe(true);
  expect(canHelp(play(work, "stock"))).toBe(true);
  expect(canHelp(play(work, "stock", "order", "hands"))).toBe(false);
  // 13:00 with nothing fetched: too late for the stock.
  expect(canHelp(play(work, "watch"))).toBe(false);
  // Ordered before the watchman is up, and the ribs can wait for one errand.
  const ordered = play(work, "stock", "order", "watch");
  expect(canHelp(ordered)).toBe(true);
  expect(canHelp(play(ordered, "tea"))).toBe(true);
  expect(canHelp(play(ordered, "room"))).toBe(false);
  expect(canHelp(play(work, "answer"))).toBe(false);
});

test("a bookmark with no version plays the old flow to its end", () => {
  const moves: Move[] = ["wood", "bamboo", "reserve", "delivery", "light", "examine", "closing", "tassel", "lock", "gong", "dawn",
    "inspect", "tassel", "quote-tassel", "visit", "granny", "carpenter", "both", "clear", "promise", "watch", "loft", "recall", "twenty",
    "report", "honour", "parade"];
  const end = resumeDays(JSON.stringify({ route: "maker", moves }))!;
  expect([end.edition, end.stage, outcome(end), paid(end)]).toEqual([1, "ending", "original", "kept"]);
  expect(bookmarkDays(end)).not.toContain("version");
  expect(resumeDays(bookmarkDays(end))).toEqual(end);
  // The same moves are not a game of the second edition.
  expect(resumeDays(JSON.stringify({ version: 2, route: "maker", moves }))).toBeNull();
});

/** Every move there is, those of the first edition with them. */
const every: Move[] = ["cloth", "horse", "tassel", "granny", "carpenter", "afu", "shitou", "both", "room", "bank", "store", "loft",
  "bamboo", "wood", "reserve", "arrange", "register", "delivery", "light", "examine", "closing", "lock", "gong", "stall", "dawn", "inspect",
  "ask", "quote-lamp", "quote-cloth", "quote-horse", "quote-tassel", "visit", "back", "clear", "defer", "promise", "decline", "stock",
  "order", "hands", "tea", "watch", "answer", "recall", "twenty", "forty", "strike", "identify", "object", "own", "report", "finish",
  "honour", "parade", "press", ...press("lamp", "cloth", "horse", "tassel", "lock", "gong", "granny", "carpenter", "watch", "tea"),
  "leave", "preview", "previewDawn", "previewSearch"];

/** One fixed way on from any state: what fits is put when it is held, the keeper is asked when it is not, and otherwise the days are passed. */
function onward(s: LanternDays): Move[] {
  if (s.doubt) return ["back"];
  const right = s.found ? held(s).find(r => breaks[s.found!].includes(r) && !s.hits.includes(r)) : undefined;
  const work = (rest: Move): Move[] => !unsettled(s) ? [rest] : right ? ["press", rest] : ["tea", rest];
  switch (s.stage) {
    case "materials": return ["bamboo", "wood", "delivery"];
    case "delivered": return ["light"];
    case "lighting": return ["examine", "closing"];
    case "closing": return ["lock"];
    case "locked": return ["gong"];
    case "bell": return ["dawn"];
    case "empty": return ["inspect"];
    case "morning": return s.paired ? ["visit"] : s.selected ? ["ask", `quote-${s.selected}`] : ["cloth"];
    case "visits": return ["granny", "carpenter", atBell(s) ?? "both"];
    case "challenge": return ["clear"];
    case "offer": return ["decline"];
    case "work": return work("answer");
    case "confront": return right ? [`press-${right}`] : ["leave"];
    case "reply": return ["own", "report"];
    case "morning5": return work("parade");
    default: return [];
  }
}

function walk(s: LanternDays): LanternDays {
  for (let i = 0; i < 80 && s.stage !== "ending"; i++) {
    let next = s;
    for (const move of onward(s)) if ((next = stepDays(s, move)) !== s) break;
    if (next === s) throw new Error(`stuck at ${s.stage}, ${s.time}: ${s.moves.join(" ")}`);
    s = next;
  }
  if (s.stage !== "ending") throw new Error(`no ending from ${s.stage}: ${s.moves.join(" ")}`);
  return s;
}

/** mulberry32: the same seed plays the same game. */
function random(seed: number) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed);
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}

test("two thousand random games: a bookmark replays each state, stays short and can always go on to the end", () => {
  test.setTimeout(180_000);
  const seen = new Set<string>();
  let longest = 0, endings = 0, confessions = 0;
  for (let game = 0; game < 2000; game++) {
    const rnd = random(game);
    let s = beginDays(routes[game % routes.length]!);
    for (let step = 0; step < 250 && s.stage !== "ending"; step++) {
      const moves = every.map(m => stepDays(s, m)).filter(next => next !== s);
      if (!moves.length) throw new Error(`no move at ${s.stage}: ${s.moves.join(" ")}`);
      s = moves[Math.floor(rnd() * moves.length)]!;
      if (!isDeepStrictEqual(resumeDays(bookmarkDays(s)), s)) throw new Error(`replay differs: ${bookmarkDays(s)}`);
      longest = Math.max(longest, s.moves.length);
      seen.add(s.stage);
      const end = walk(s);
      // Whoever is found by the fourth evening can still be brought to tell.
      if (s.found && dayOf(s.time) < 5 && !confessed(end)) throw new Error(`left untold from: ${s.moves.join(" ")}`);
    }
    if (s.stage === "ending") endings++;
    if (confessed(s)) confessions++;
  }
  expect(longest).toBeLessThanOrEqual(200);
  expect(endings).toBeGreaterThan(1000);
  expect(confessions).toBeGreaterThan(20);
  expect([...seen].sort()).toEqual(["bell", "challenge", "closing", "confront", "delivered", "empty", "ending", "lighting", "locked",
    "materials", "morning", "morning5", "offer", "reply", "visits", "work"]);
});
