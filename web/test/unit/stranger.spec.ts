import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { expect, test } from "@playwright/test";
import { hasMessage, translate, type MessageKey } from "../../src/i18n/index.ts";
import { at, dayOf } from "../../src/page/lantern-days.ts";
import { advance, appointments, bears, beginCase, calls, canNegotiate, caseBookmark, drawCase, grounds, holds, identities,
  lacking, MISSED, parts, queries, questions, remark, resumeCase, suppers, told, topics,
  type CaseFile, type Move, type Note, type Query, type Short } from "../../src/page/stranger.ts";

type Identity = typeof identities[number];

/** The first day on which a note can be in the notebook. */
const firstDay: Record<Note, number> = {
  claim: 1, paper: 1, rib: 1, knot: 1, sent: 2, deposit: 2, mass: 3, mark: 3, seen: 3,
  paste: 4, craft: 4, bind: 4, walkout: 4, nod: 4, ticket: 4, empty: 4, silence: 4, slip: 4,
  vague: 4, hurry: 4, years: 4, proper: 4, sulk: 4, early: 4, indoors: 4,
};
const notes = Object.keys(topics) as Note[];

/** Which notes speak of which question, and which pairs get the truth out of which visitor. */
const speaks: Record<Query, string[]> = {
  made: "paper rib knot mass mark seen craft bind".split(" "),
  origin: "mass mark seen craft bind walkout slip vague years proper sulk early indoors".split(" "),
  handover: "deposit ticket nod walkout empty mass hurry sulk indoors".split(" "),
};
const pairs: Record<Identity, string[]> = {
  swindler: "mass+knot mass+vague ticket+deposit ticket+nod ticket+mass ticket+hurry".split(" "),
  master: ("mark+paper mark+craft mark+walkout craft+walkout walkout+deposit walkout+empty years+mark years+craft " +
    "years+walkout proper+mark proper+craft proper+walkout sulk+mark sulk+craft sulk+walkout").split(" "),
  fugitive: "bind+rib bind+seen bind+slip seen+slip early+seen early+bind indoors+seen indoors+bind".split(" "),
};
const two = (a: string, b: string) => [a, b].sort().join("+");
const winning = (route: Identity, query: Query, a: Note, b: Note) =>
  speaks[query].includes(a) && speaks[query].includes(b) && pairs[route].some(p => two(...p.split("+") as [string, string]) === two(a, b));
/** What the page says about two notes that speak of the question and do not hold together. */
const lack: Record<Query, Partial<Record<Short, string>>> = {
  made: {
    look: "paper+rib paper+knot rib+knot", mass: "mass+paper mass+rib", mark: "mark+rib mark+knot",
    craft: "craft+paper craft+rib craft+knot", bind: "bind+paper bind+knot", seen: "seen+paper seen+rib seen+knot",
  },
  origin: {},
  handover: { pay: "sulk+deposit sulk+empty" },
};
const lackOf = (query: Query, a: Note, b: Note): Short =>
  (Object.entries(lack[query]).find(([, listed]) => (listed ?? "").split(" ").some(p => two(...p.split("+") as [string, string]) === two(a, b)))?.[0]
    ?? "nosign") as Short;

/** The notes of a case that could not have been made by its day. */
const early = (s: CaseFile) => s.notes.filter(n => dayOf(s.time) < firstDay[n]);

/** Takes the moves one by one. Each changes the case, its bookmark replays to the same case, and no note is early. */
function play(s: CaseFile, ...moves: Move[]) {
  for (const move of moves) {
    const next = advance(s, move);
    const wrong = next === s ? "no change" : !isDeepStrictEqual(resumeCase(caseBookmark(next)), next) ? "the bookmark differs" :
      next.moves.length >= 100 ? "the bookmark is long" : early(next).join();
    expect(wrong, `${s.stage} at ${s.time}: ${move}`).toBe("");
    s = next;
  }
  return s;
}

/** Both languages have words under the key. */
function said(key: string) {
  expect(hasMessage(key), key).toBe(true);
  for (const lang of ["zh", "en"] as const) expect(translate(lang, key as MessageKey).trim(), `${lang} ${key}`).not.toBe("");
}

/** Every way to the sixth day: with the peddler or without, one call on each of two days and any that still fit on
    the sixth, with any of the three questions over supper. */
const found = new Map<Identity, CaseFile[]>();
function sixthDays(route: Identity): CaseFile[] {
  const known = found.get(route);
  if (known) return known;
  const all: CaseFile[] = [];
  const walk = (s: CaseFile) => {
    if (s.stage === "notes") all.push(s);
    for (const { id, late } of appointments(s)) {
      if (late) continue;
      const out = play(s, id);
      for (const back of id === "guest" ? suppers.map(q => play(out, q)) : [out]) walk(play(back, "next"));
    }
  };
  for (const way of [["pedlar", "added"], ["survey"]] as const) {
    walk(play(beginCase(route), "paper", "rib", "knot", "deposit", "paid", ...way));
  }
  found.set(route, all);
  return all;
}

test("the seven clues and six ways to question the guest agree with the town script", () => {
  const script = JSON.parse(readFileSync(new URL("../../../content/compiled/stranger.json", import.meta.url), "utf8"));
  const name = (n: Note) => ["mass", "mark", "seen"].includes(n) ? "e_pedlar_" + n : "e_" + n;
  const sets = identities.flatMap(route => grounds[route].map(notes => ({ tells: "v_" + route, items: notes.map(name).sort() })));
  expect(sets).toHaveLength(6);
  expect(new Set(sets.flatMap(set => set.items)).size).toBe(7);
  expect(script.evidence_sets).toHaveLength(sets.length);
  for (const row of script.evidence_sets) expect(sets).toContainEqual({ tells: row.tells, items: row.items.sort() });
});

test("no clue about the visitor's identity is available before the third afternoon", () => {
  for (const route of identities) for (const edition of [2, 3] as const) {
    const start = beginCase(route, edition);
    expect(advance(start, "deposit")).toBe(start);
    const tea = play(start, "knot", "rib", "paper", "rib", "deposit", "rumour", "back", "paid");
    expect(tea.notes).toEqual(["claim", "knot", "paper", "rib", "deposit", ...(edition === 3 ? ["sent"] : [])]);
    expect(tea.time).toBe(at(3, 14));
    const asked = play(tea, "pedlar", "echo");
    expect(asked.notes).toEqual(tea.notes);
    expect(advance(asked, "added")).toBe(asked);
    const missed = play(tea, edition === 3 ? "survey" : "miss");
    expect(advance(missed, "pedlar")).toBe(missed);
    expect(missed.notes).toEqual(tea.notes);
    expect(drawCase(route)).not.toBe(route);
  }
});

test("no note comes before its day, whatever the order of the visits and the question over supper", () => {
  for (const route of identities) {
    const ways = sixthDays(route);
    expect(ways.length).toBeGreaterThan(50);
    expect(ways.filter(s => dayOf(s.time) !== 6 || early(s).length)).toEqual([]);
  }
});

test("on the sixth day the right pairs get the truth out and every other pair is answered, never at a dead end", () => {
  test.setTimeout(240_000);
  const keys = new Set<string>();
  for (const route of identities) {
    // There are some hundred thousand things to hold, so what is wrong is gathered and looked at once.
    const wrong = new Set<string>();
    const check = (held: boolean, what: string) => {
      if (!held) wrong.add(what);
    };
    const done = new Set<string>();
    const reached = new Set<string>();
    for (const s of sixthDays(route)) {
      // Whatever the notebook holds, the manager can stay away or go back to the third day.
      check(advance(s, "wait").stage === "ending" && advance(s, "rewind").stage === "tea", "a dead end");
      const page = `${[...s.notes].sort().join()} ${s.time}`;
      if (done.has(page)) continue;
      done.add(page);
      for (const query of queries) {
        const asked = advance(s, query);
        const speaking = s.notes.filter(n => speaks[query].includes(n)).length;
        check(lacking(asked) === (speaking > 1 ? null : speaking ? "one" : "none"), `${query}: lacking among ${s.notes}`);
        for (const [i, a] of s.notes.entries()) for (const b of s.notes.slice(i + 1)) {
          const first = advance(asked, `cite-${a}`);
          const both = advance(first, `cite-${b}`);
          // A note that says nothing about the question is not taken, and the page says why.
          for (const [before, n, after] of [[asked, a, first], [first, b, both]] as const) {
            const fits = speaks[query].includes(n);
            check((after === before) === !fits, `${query} ${n}: taken or not`);
            check(isDeepStrictEqual(remark(before, `cite-${n}`, after), fits ? null : { aside: n }), `${query} ${n}: remark`);
          }
          if (!speaks[query].includes(a) || !speaks[query].includes(b)) continue;
          const tried = advance(both, "ask");
          const name = `${query} ${two(a, b)}`;
          if (winning(route, query, a, b)) {
            check(tried.stage === "reply" && tried.time === at(6, 18), `${name}: no reply`);
            check(isDeepStrictEqual(tried.moves.slice(-4), [query, `cite-${a}`, `cite-${b}`, "ask"]), `${name}: moves`);
            check(remark(both, "ask", tried) === null, `${name}: remark`);
            check(isDeepStrictEqual(resumeCase(caseBookmark(tried)), tried), `${name}: bookmark`);
            keys.add(`stranger.truth.${route}.${query}`);
            for (const n of told(tried.cited)) keys.add(`stranger.cite.${n}`);
            for (const decision of ["refund", "hire", "terms"] as const) {
              check(advance(tried, decision).stage === "ending", `${name}: ${decision}`);
            }
            reached.add(name);
          } else {
            const short = lackOf(query, a, b);
            check(tried.stage === "notes" && tried.time === Math.min(both.time + MISSED, at(6, 18)), `${name}: at ${tried.time}`);
            check(isDeepStrictEqual(tried.cited, both.cited) && tried.query === query, `${name}: the choice goes`);
            check(isDeepStrictEqual(remark(both, "ask", tried), { short, quarter: tried.time > both.time }), `${name}: ${short}`);
            keys.add(`stranger.short.${short}`);
          }
        }
      }
    }
    expect([...wrong].slice(0, 20), route).toEqual([]);
    // Every pair of the list can be put together on some way, on each question that both notes speak of.
    const listed = queries.flatMap(query => pairs[route].map(p => p.split("+") as [Note, Note])
      .filter(([a, b]) => speaks[query].includes(a) && speaks[query].includes(b)).map(([a, b]) => `${query} ${two(a, b)}`));
    expect([...reached].sort()).toEqual(listed.sort());
  }
  for (const key of keys) said(key);
});

test("the table of notes and pairs is the one the page plays by", () => {
  const wrong: string[] = [];
  for (const query of queries) for (const n of notes) if (bears(query, n) !== speaks[query].includes(n)) wrong.push(`${query} ${n}`);
  for (const route of identities) for (const query of queries) for (const [i, a] of notes.entries()) for (const b of notes.slice(i + 1)) {
    if (holds(route, query, [a, b]) !== winning(route, query, a, b)) wrong.push(`${route} ${query} ${two(a, b)}`);
  }
  expect(wrong).toEqual([]);
});

test("for each visitor one detail of the first day counts, with one witness", () => {
  const counting = { swindler: "knot+mass", master: "mark+paper", fugitive: "bind+rib" };
  for (const route of identities) {
    const counted = parts.flatMap(part => notes.filter(other => other !== part).flatMap(other =>
      queries.filter(query => holds(route, query, [part, other])).map(query => `${query} ${two(part, other)}`)));
    expect(counted).toEqual([`made ${counting[route]}`]);
  }
});

test("two notes that do not hold together cost a quarter of an hour, not past six, and the boat can go for it", () => {
  const sixth = play(beginCase("swindler"), "knot", "deposit", "paid", "pedlar", "added", "zhou", "next", "craft", "next");
  expect(sixth.time).toBe(at(6, 12, 15));
  const chosen = play(sixth, "handover", "cite-deposit", "cite-nod");
  const once = play(chosen, "ask");
  expect(once.time).toBe(at(6, 12, 15) + MISSED);
  expect(once.moves.at(-1)).toBe("miss");
  expect(remark(chosen, "ask", once)).toEqual({ short: "nosign", quarter: true });
  const late = play(once, "ask", "ask");
  expect(late.time).toBe(at(6, 12, 15) + 3 * MISSED);
  expect(appointments(late).find(a => a.id === "boat")!.late).toBe(true);
  expect(advance(late, "boat")).toBe(late);
  let six = late;
  while (six.time < at(6, 18)) six = play(six, "ask");
  expect(six.time).toBe(at(6, 18));
  expect(six.moves.filter(m => m === "miss")).toHaveLength(Math.ceil((at(6, 18) - at(6, 12, 15)) / MISSED));
  // At six a try costs nothing and leaves nothing in the bookmark.
  const again = advance(six, "ask");
  expect(again).toBe(six);
  expect(remark(six, "ask", again)).toEqual({ short: "nosign", quarter: false });
  expect(resumeCase(JSON.stringify({ version: 3, route: "swindler", moves: [...six.moves, "miss"] }))).toBeNull();
  const reply = play(six, "made", "cite-mass", "cite-knot", "ask");
  expect(reply.stage).toBe("reply");
  expect(reply.time).toBe(at(6, 18));
});

test("a third note takes the older one's place, and another question keeps what speaks of it", () => {
  const sixth = play(beginCase("swindler"), "paper", "deposit", "paid", "pedlar", "added", "boat", "next", "zhou", "next");
  // Without a question there is nothing to choose a note for, and two notes are needed to go.
  expect(advance(sixth, "cite-deposit")).toBe(sixth);
  expect(advance(sixth, "ask")).toBe(sixth);
  const one = play(sixth, "handover", "cite-deposit");
  expect(advance(one, "handover")).toBe(one);
  expect(advance(one, "ask")).toBe(one);
  const full = play(one, "cite-nod", "cite-ticket");
  expect(full.cited).toEqual(["nod", "ticket"]);
  const changed = play(full, "cite-nod", "cite-mass");
  expect(changed.cited).toEqual(["ticket", "mass"]);
  expect(play(changed, "made").cited).toEqual(["mass"]);
  expect(play(changed, "origin", "handover").cited).toEqual(["mass"]);
  const away = play(changed, "craft");
  expect(away).toMatchObject({ stage: "report", query: "handover", cited: ["ticket", "mass"] });
  expect(play(away, "next")).toMatchObject({ stage: "notes", query: "handover", cited: ["ticket", "mass"] });
});

test("rewind goes back to the third afternoon of the same edition and forgets the choice", () => {
  const tea = play(beginCase("master"), "paper", "deposit", "paid");
  const chosen = play(tea, "pedlar", "added", "zhou", "next", "craft", "next", "made", "cite-paper", "cite-craft");
  const tried = advance(chosen, "ask");
  expect(tried.stage).toBe("notes");
  expect(play(tried, "rewind")).toEqual(tea);
  const ended = play(tried, "cite-mark", "ask", "refund");
  expect(play(ended, "rewind")).toEqual(tea);
  expect(play(ended, "rewind").edition).toBe(3);
  const old = play(beginCase("master", 2), "paper", "deposit", "paid", "survey", "zhou", "next", "boat", "next", "wait");
  expect(play(old, "rewind").edition).toBe(2);
});

test("supper is one question of three, and each visitor answers it in a way of their own", () => {
  const answers = {
    swindler: ["silence", "vague", "hurry"], master: ["years", "proper", "sulk"], fugitive: ["slip", "early", "indoors"],
  } as const;
  for (const route of identities) {
    const visits = play(beginCase(route), "paper", "deposit", "paid", "survey");
    const table = play(visits, "guest");
    expect(table.stage).toBe("supper");
    expect(table.time).toBe(at(4, 18));
    expect(table.notes).toEqual(visits.notes);
    expect(appointments(table)).toEqual([]);
    for (const [i, question] of suppers.entries()) {
      const answered = play(table, question);
      expect(answered).toMatchObject({ stage: "report", time: at(4, 18, 45) });
      expect(answered.notes.at(-1)).toBe(answers[route][i]);
      expect(play(answered, "next")).toMatchObject({ stage: "visits", time: at(5, 8) });
    }
    const older = play(beginCase(route, 2), "paper", "deposit", "paid", "survey", "guest");
    expect(older.stage).toBe("report");
  }
});

test("the maker reads the thread on the fugitive's lantern and the frame of the master's", () => {
  for (const [route, edition, note] of [["fugitive", 3, "bind"], ["master", 3, "craft"], ["swindler", 3, "paste"],
    ["fugitive", 2, "craft"]] as const) {
    const seen = play(beginCase(route, edition), "paper", "deposit", "paid", "survey", "craft");
    expect(seen.notes.at(-1)).toBe(note);
  }
});

test("each text that the sixth day, the supper and the reply can ask for is in both languages", () => {
  for (const n of notes) {
    said(`stranger.note.${n}`);
    const topic = topics[n];
    said(topic === "own" || topic === "paste" || topic === "silence" ? `stranger.aside.${topic}` : `stranger.topic.${topic}`);
  }
  const taken = notes.filter(n => queries.some(query => bears(query, n)));
  expect(told(notes).slice().sort()).toEqual(taken.slice().sort());
  for (const n of taken) said(`stranger.cite.${n}`);
  for (const query of queries) {
    said(`stranger.query.${query}`);
    said(`stranger.about.${query}`);
    said(`stranger.brush.${query}`);
  }
  for (const key of ["aside", "quarter", "go", "pick.query", "pick.notes", "head.settle", "head.supper", "supper", "wine",
    "ease", "anew", "again", "refund"]) said(`stranger.${key}`);
  for (const short of ["none", "one", "look", "mass", "mark", "craft", "bind", "seen", "pay", "nosign"]) said(`stranger.short.${short}`);
  for (const call of calls) said(`stranger.hint.${call}`);
  for (const key of ["craft", "zhou", "boat", "guest", "name", "lantern"]) said(`stranger.prompt.${key}`);
  for (const route of identities) {
    for (const query of queries) {
      if (notes.some((a, i) => notes.slice(i + 1).some(b => holds(route, query, [a, b])))) said(`stranger.truth.${route}.${query}`);
    }
    for (const key of ["terms", "settle", "hire"]) said(`stranger.${key}.${route}`);
    for (const decision of ["refund", "hire", "wait", "terms"]) said(`stranger.end.${route}.${decision}`);
  }
  said("lost.fin");
});

test("a bookmark of edition 3 keeps the story and the choice, and nothing it cannot have", () => {
  const base = ["paper", "deposit", "paid", "pedlar", "added", "zhou", "next", "craft", "next"];
  const bookmark = (moves: string[], more: Record<string, unknown> = {}) =>
    JSON.stringify({ version: 3, route: "swindler", moves, ...more });
  const sixth = resumeCase(bookmark(base))!;
  expect(sixth).toMatchObject({ edition: 3, stage: "notes", query: null, cited: [] });
  expect(JSON.parse(caseBookmark(sixth))).toEqual({ version: 3, route: "swindler", moves: base, pick: { question: null, cited: [] } });
  for (const moves of [
    [...base, "cite-mass"],
    [...base, "made"],
    [...base, "made", "cite-paper"],
    [...base, "made", "cite-paper", "ask"],
    [...base, "made", "cite-paper", "cite-knot", "ask"],
    [...base, "handover", "cite-deposit", "cite-nod", "ask"],
    [...base, "rewind"],
    [...base, "back"],
    [...base, "refund"],
    ["paper", "deposit", "paid", "miss"],
    ["paper", "deposit", "paid", "survey", "home"],
    ["paper", "deposit", "paid", "survey", "guest", "cite-silence"],
    Array<string>(101).fill("paper"),
  ]) expect(resumeCase(bookmark(moves)), moves.slice(base.length).join()).toBeNull();
  for (const broken of [JSON.stringify({ version: 4, route: "swindler", moves: [] }),
    JSON.stringify({ version: "3", route: "swindler", moves: [] }), JSON.stringify({ version: null, route: "swindler", moves: [] }),
    bookmark(["paper"], { route: "other" })]) expect(resumeCase(broken), broken).toBeNull();
  // The choice of the moment is checked against the notebook and against the question.
  for (const [pick, query, cited] of [
    [{ question: "made", cited: ["paper", "mass"] }, "made", ["paper", "mass"]],
    [{ question: "made", cited: ["rib", "mass"] }, "made", ["mass"]],
    [{ question: "made", cited: ["nod", "paper", "paste"] }, "made", ["paper"]],
    [{ question: "made", cited: ["paper", "paper", "mass"] }, "made", ["paper", "mass"]],
    [{ question: "handover", cited: ["deposit", "nod", "mass"] }, "handover", ["nod", "mass"]],
    [{ question: "else", cited: ["mass"] }, null, []],
    [{ cited: ["mass"] }, null, []],
    [{ question: "made", cited: "mass" }, "made", []],
    [5, null, []],
    [null, null, []],
  ] as const) expect(resumeCase(bookmark(base, { pick })), JSON.stringify(pick)).toMatchObject({ query, cited });
  const early = resumeCase(bookmark(base.slice(0, 3), { pick: { question: "made", cited: ["paper"] } }));
  expect(early).toMatchObject({ stage: "tea", query: null, cited: [] });
});

test("each identity permits both proofs, both settlements and a missed meeting", () => {
  for (const [i, route] of identities.entries()) {
    const tea = play(beginCase(route, 2), "paper", "deposit", "paid");
    for (const withPedlar of [true, false]) {
      const visits = withPedlar ? play(tea, "pedlar", "added") : play(tea, "miss");
      const second = route === "master" ? "zhou" : route === "fugitive" ? "guest" : "boat";
      const file = play(visits, "craft", "next", second, "next");
      expect(file.time).toBe(at(6, 12, 15));
      expect(play(file, "wait").decision).toBe("wait");
      expect(play(file, "rewind")).toEqual(tea);
      const notes: Note[] = withPedlar ? [...grounds[route][0]!, file.notes.at(-1)!] :
        route === "swindler" ? ["ticket", "deposit"] : grounds[route][1]!;
      let s = file;
      for (const n of notes) s = play(s, `cite-${n}`);
      const question = play(s, "ask");
      expect(question.stage).toBe("question");
      expect(play(question, "revise")).toEqual(s);
      expect(play(question, questions[(i + 1) % 3]!, "back")).toEqual(question);
      const reply = play(question, questions[i]!);
      expect(reply.time).toBe(at(6, 18));
      for (const decision of ["refund", "hire"] as const) {
        const end = play(reply, decision);
        expect(end.stage).toBe("ending");
        expect(end.decision).toBe(decision);
        expect(play(end, "rewind")).toEqual(tea);
      }
    }
  }
});

test("the paper and the receipt need someone who can read the mark or confirm the crossing", () => {
  for (const [route, first, witness] of [["master", "paper", "mark"], ["swindler", "deposit", "ticket"]] as const) {
    const s = play(beginCase(route, 2), "paper", "deposit", "paid", "pedlar", "added", "boat", "next", "zhou", "next");
    const alone = play(s, `cite-${first}`, "ask");
    expect(alone.doubt).toBe(first);
    expect(play(alone, "back", `cite-${witness}`, "ask").stage).toBe("question");
    expect(play(s, `cite-${witness}`, `cite-${first}`, "ask").stage).toBe("question");
  }
});

test("the inn closes too soon for another supper, but the last boat enquiry can still fit", () => {
  const s = play(beginCase("swindler", 2), "paper", "deposit", "paid", "miss", "zhou", "next", "craft", "next");
  expect(appointments(s)).toEqual([
    { id: "boat", start: at(6, 12, 15), end: at(6, 12, 45), late: false },
    { id: "guest", start: at(6, 18), end: at(6, 18, 45), late: true },
  ]);
  expect(advance(s, "guest")).toBe(s);
  expect(advance(s, "cite-ticket")).toBe(s);
  const ready = play(s, "cite-claim", "boat", "next", "cite-ticket", "ask", "back", "cite-claim");
  expect(ready.time).toBe(at(6, 12, 45));
  expect(play(ready, "ask").stage).toBe("question");
});

test("only the chosen records count, and the last afternoon can be played again without changing the draw", () => {
  const s = play(beginCase("fugitive", 2), "knot", "deposit", "paid", "miss", "boat", "next", "zhou", "next");
  const waiting = play(s, "craft", "next", "cite-craft", "ask");
  expect(waiting.doubt).toBe("more");
  expect(advance(waiting, "cite-slip")).toBe(waiting);
  const rewound = play(waiting, "back", "rewind", "pedlar", "added", "guest", "next", "craft", "next");
  const mixed = play(rewound, "cite-seen", "cite-claim", "cite-slip");
  expect(mixed.doubt).toBe("limit");
  expect(play(mixed, "back", "ask").doubt).toBe("mix");
  const initial = play(mixed, "back", "cite-claim", "ask", "debt");
  expect(initial.doubt).toBe("check");
  const again = play(initial, "back");
  expect(again.cited).toEqual(["seen"]);
  expect(play(again, "cite-slip", "ask", "debt").stage).toBe("reply");
});

test("a damaged bookmark cannot invent a visit or a decision", () => {
  for (const broken of [null, "", "{", "null", "[]", '{"route":"master","moves":[1]}',
    '{"route":"master","moves":["paper","deposit","paid","miss","cite-mark"]}',
    '{"route":"master","moves":["refund"]}', '{"route":"other","moves":[]}']) expect(resumeCase(broken)).toBeNull();
  expect(resumeCase('{"route":"master","moves":[],"stage":"ending","decision":"hire"}')).toEqual(beginCase("master", 2));
});

test("stopping to inspect the bamboo may cost the final chance to ask the boatman", () => {
  const s = play(beginCase("swindler", 2), "rib", "deposit", "paid", "pedlar", "added", "zhou", "next", "guest", "next");
  const late = play(s, "craft", "next");
  expect(appointments(late)).toEqual([{ id: "boat", start: at(6, 12, 55), end: at(6, 13, 25), late: true }]);
  expect(advance(late, "boat")).toBe(late);
  expect(play(late, "cite-mass", "ask").stage).toBe("question");
  expect(play(s, "boat", "next", "cite-mass", "cite-ticket", "ask").stage).toBe("question");
  expect(play(late, "cite-rib", "ask").doubt).toBe("rib");
});

test("all 36 visit orders require independent support and preserve the visitor on rewind", () => {
  for (const [i, route] of identities.entries()) {
    const tea = play(beginCase(route, 2), "paper", "deposit", "paid");
    const clue = grounds[route][0]![0]!;
    const other = (["ticket", "walkout", "slip"] as const)[i]!;
    for (const a of calls) for (const b of calls) if (a !== b) {
      const s = play(tea, "pedlar", "added", a, "next", b, "next", `cite-${clue}`);
      const check = play(s, "ask", questions[i]!);
      expect(check.doubt).toBe("check");
      expect(play(check, "back")).toEqual(s);
      expect(play(s, "rewind")).toEqual(tea);
      if (s.notes.includes(other)) {
        const done = play(s, `cite-${other}`, "ask", questions[i]!);
        expect(canNegotiate(done)).toBe(true);
        expect(play(done, "terms").decision).toBe("terms");
        expect(play(done, "terms", "rewind")).toEqual(tea);
      }
    }
  }
});

test("walking the route leaves time for the boatman after the inspection", () => {
  const s = play(beginCase("swindler", 2), "knot", "deposit", "paid", "survey", "guest", "next", "zhou", "next");
  expect(s.time).toBe(at(6, 11, 45));
  const ready = play(s, "craft", "next", "boat", "next", "cite-deposit", "cite-ticket", "ask", "passage");
  expect(play(ready, "terms").stage).toBe("ending");
});

test("a first-edition agreement survives the new interview rules", () => {
  const moves = ["paper", "deposit", "paid", "pedlar", "added", "zhou", "next", "guest", "next", "cite-mass", "ask", "passage"];
  const old = resumeCase(JSON.stringify({ route: "swindler", moves }))!;
  expect(old.stage).toBe("reply");
  expect(old.edition).toBe(1);
  expect(play(old, "hire").decision).toBe("hire");
  expect(resumeCase(JSON.stringify({ version: 2, route: "swindler", moves: [...moves, "hire"] }))).toBeNull();
});
