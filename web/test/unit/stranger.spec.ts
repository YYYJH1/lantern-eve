import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { at } from "../../src/page/lantern-days.ts";
import { advance, appointments, caseBookmark, canNegotiate, beginCase, drawCase, grounds, identities, questions, resumeCase,
  type CaseFile, type Move, type Note } from "../../src/page/stranger.ts";

function play(s: CaseFile, ...moves: Move[]) {
  for (const move of moves) {
    const next = advance(s, move);
    expect(next, `${s.stage}: ${move}`).not.toBe(s);
    expect(resumeCase(caseBookmark(next))).toEqual(next);
    s = next;
  }
  return s;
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
  for (const route of identities) {
    const start = beginCase(route);
    expect(advance(start, "deposit")).toBe(start);
    const tea = play(start, "knot", "rib", "paper", "rib", "deposit", "rumour", "back", "paid");
    expect(tea.notes).toEqual(["claim", "knot", "paper", "rib", "deposit"]);
    expect(tea.time).toBe(at(3, 14));
    const asked = play(tea, "pedlar", "echo");
    expect(asked.notes).toEqual(tea.notes);
    expect(advance(asked, "added")).toBe(asked);
    const missed = play(tea, "miss");
    expect(advance(missed, "pedlar")).toBe(missed);
    expect(missed.notes).toEqual(tea.notes);
    expect(drawCase(route)).not.toBe(route);
  }
});

test("each identity permits both proofs, both settlements and a missed meeting", () => {
  for (const [i, route] of identities.entries()) {
    const tea = play(beginCase(route), "paper", "deposit", "paid");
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
    const s = play(beginCase(route), "paper", "deposit", "paid", "pedlar", "added", "boat", "next", "zhou", "next");
    const alone = play(s, `cite-${first}`, "ask");
    expect(alone.doubt).toBe(first);
    expect(play(alone, "back", `cite-${witness}`, "ask").stage).toBe("question");
    expect(play(s, `cite-${witness}`, `cite-${first}`, "ask").stage).toBe("question");
  }
});

test("the inn closes too soon for another supper, but the last boat enquiry can still fit", () => {
  const s = play(beginCase("swindler"), "paper", "deposit", "paid", "miss", "zhou", "next", "craft", "next");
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
  const s = play(beginCase("fugitive"), "knot", "deposit", "paid", "miss", "boat", "next", "zhou", "next");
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
  expect(resumeCase('{"route":"master","moves":[],"stage":"ending","decision":"hire"}')).toEqual(beginCase("master"));
});

test("stopping to inspect the bamboo may cost the final chance to ask the boatman", () => {
  const s = play(beginCase("swindler"), "rib", "deposit", "paid", "pedlar", "added", "zhou", "next", "guest", "next");
  const late = play(s, "craft", "next");
  expect(appointments(late)).toEqual([{ id: "boat", start: at(6, 12, 55), end: at(6, 13, 25), late: true }]);
  expect(advance(late, "boat")).toBe(late);
  expect(play(late, "cite-mass", "ask").stage).toBe("question");
  expect(play(s, "boat", "next", "cite-mass", "cite-ticket", "ask").stage).toBe("question");
  expect(play(late, "cite-rib", "ask").doubt).toBe("rib");
});

test("all 36 visit orders require independent support and preserve the visitor on rewind", () => {
  const calls = ["craft", "zhou", "boat", "guest"] as const;
  for (const [i, route] of identities.entries()) {
    const tea = play(beginCase(route), "paper", "deposit", "paid");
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
  const s = play(beginCase("swindler"), "knot", "deposit", "paid", "survey", "guest", "next", "zhou", "next");
  expect(s.time).toBe(at(6, 11, 45));
  const ready = play(s, "craft", "next", "boat", "next", "cite-deposit", "cite-ticket", "ask", "passage");
  expect(play(ready, "terms").stage).toBe("ending");
});

test("a first-edition agreement survives the new interview rules", () => {
  const moves = ["paper", "deposit", "paid", "pedlar", "added", "zhou", "next", "guest", "next", "cite-mass", "ask", "passage"];
  const old = resumeCase(JSON.stringify({ route: "swindler", moves }))!;
  expect(old.stage).toBe("reply");
  expect(play(old, "hire").decision).toBe("hire");
  expect(resumeCase(JSON.stringify({ version: 2, route: "swindler", moves: [...moves, "hire"] }))).toBeNull();
});
