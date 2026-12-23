import { test, expect } from "@playwright/test";
import type { Detail, NotebookEntry, NoteSource } from "../../src/page/notebook.ts";
import { nextStep, questionForLine, readSpeeches, speechAt } from "../../src/page/hearing.ts";
import { readStatement } from "../../src/page/slice.ts";
import { answerClerk, clerkEnd, clerkScene, hearClerk, readClerk, SHOPKEEPER } from "../../src/page/clerk.ts";
import { CLERK } from "../../src/page/tutorial.ts";
import * as stmt from "../support/statement.ts";

const text = { zh: "原话", en: "An account" };
const witness = (whoId: string): NoteSource => ({ kind: "heard", whoId, who: text, how: "saw", via: null });
const note = (id: string, source: NoteSource): NotebookEntry =>
  ({ id, source, at: null, text, marks: [], chain: [], caseRole: "account" });

test("the eight sets of evidence never turn a clue or a report into a witness", () => {
  const sets: [string, Detail[], Detail | null][] = [
    ["boat", ["impact", "repair"], "impact"], ["boat", ["pole", "scratches"], "pole"], ["boat", ["scratches", "repair"], null],
    ["flood", ["water", "timber", "overflow"], "overflow"], ["flood", ["lamp"], "lamp"],
    ["drunk", ["crossing"], "crossing"], ["drunk", ["print", "wine", "lamp"], null], ["drunk", ["print", "crossing"], "crossing"],
  ];
  for (const [option, facts, wanted] of sets) {
    const entries = facts.map(kind => {
      const who = kind === "lamp" ? "miaozhu" : kind === "impact" ? "xiao_man" : "gengfu";
      const source: NoteSource = ["crossing", "impact", "lamp", "overflow", "pole"].includes(kind) ? witness(who) : { kind: "seen" };
      return { ...note(kind, source), observations: [{ source, kind, text, entry: kind }] };
    });
    const line = { part: "cause" as const, option, notes: [...facts] };
    expect(questionForLine(line, entries).source?.part ?? null).toBe(wanted);
    expect(questionForLine({ ...line, notes: [] }, entries).source).toBeNull();
    for (const entry of entries) entry.observations[0]!.source = { kind: "heard", how: "heard", who: text, whoId: "gengfu", via: null };
    expect(questionForLine(line, entries).source).toBeNull();
  }
});

test("once the one it names has owned up, the reading rests on that and nobody else is asked", () => {
  const own = (whoId: string): NotebookEntry => ({ ...note("own", witness(whoId)), caseRole: "admission" });
  const seen: NotebookEntry = { ...note("pole", witness("gengfu")), observations: [{ source: witness("gengfu"), kind: "pole", text, entry: "pole" }] };
  const line = (option: string) => ({ part: "cause" as const, option, notes: ["pole", "own"] });
  const said = questionForLine(line("boat"), [seen, own("old_he")]);
  expect([said.admitted?.id, said.source, said.id]).toEqual(["own", null, "own"]);
  expect(questionForLine(line("drunk"), [own("zhou_dalang")]).admitted?.id).toBe("own");
  // It is no answer to a reading that names somebody else, or nobody, and none when the reading did not have it.
  expect(questionForLine(line("drunk"), [own("old_he")]).admitted).toBeNull();
  expect(questionForLine(line("flood"), [own("old_he")]).admitted).toBeNull();
  const without = questionForLine({ ...line("boat"), notes: ["pole"] }, [seen, own("old_he")]);
  expect([without.admitted, without.source?.part]).toEqual([null, "pole"]);
});

test("the fifth day keeps a fourth-day reading, including its minute and only the evidence held then", () => {
  const first = readStatement({ statement: stmt.readyKey({ last: { ...stmt.LAST_WRONG, minute: 37 } }) })!;
  const old = speechAt(first, true)!;
  const fifth = readStatement({ statement: stmt.readyKey({ last: stmt.LAST_TOLD }) })!;
  const revised = fifth.parts[0]!;
  revised.chosen = "c_flood";
  revised.options[0]!.entries.push("future");
  const saved = JSON.parse(JSON.stringify([old, speechAt(fifth, true)]));
  const list = readSpeeches(saved, fifth);
  expect(list.map(s => s.lines[0]?.option)).toEqual(["c_boat", "c_flood"]);
  expect(list[0]!.lines[0]!.notes).not.toContain("future");
  expect(list[0]!.result.minute).toBe(37);
  expect(list.map(nextStep)).toEqual(["amend", "settled"]);
  expect(readSpeeches(undefined, first)[0]!.lines).toEqual([]);
  expect(readSpeeches(saved, null)).toEqual([]);
  expect(readSpeeches(saved, first)).toHaveLength(1);
  const result = { ...list[1]!.result, told: false };
  const run = (patch: Partial<typeof result>, proof = true) => nextStep({ proof, result: { ...result, ...patch }, lines: [] });
  expect(run({}, false)).toBe("proof");
  expect(run({ named: 4 })).toBe("few");
  expect(run({ percent: 59 })).toBe("unconvinced");
  expect(run({ elder: "absent" })).toBe("absent");
  expect(run({ elder: "refused" })).toBe("refused");
});

const entries = [note("saw", witness(CLERK))];
const statement = { kind: "clarified", prop: "pr_liner_damaged_jealous", judgment: "unsupported", basis: ["saw"], audience: [] };
const present = { ...statement, audience: [{ npc: SHOPKEEPER, after: "unsure" }] };
const now = { day: 2, hour: 8 };
const next = { day: 3, hour: 9 };
test("the shop must hear the public correction, in person or later, before the clerk will speak", () => {
  expect(hearClerk(null, present, 1, [])).toBeNull();
  expect(hearClerk(null, { ...present, basis: ["other"] }, 1, entries)).toBeNull();
  const wait = hearClerk(null, statement, 1, entries)!;
  expect(clerkScene(wait, CLERK, next)).toBeNull();
  expect(clerkEnd(wait)).toBeNull();
  const news = { kind: "told", speaker: "player", listener: SHOPKEEPER, prop: "pr_set_straight", outcome: "took" };
  expect(hearClerk(null, news, 2, entries)).toBeNull();
  expect(hearClerk(wait, { ...news, outcome: "caught" }, 2, entries)).toEqual(wait);
  const heard = hearClerk(wait, news, 2, entries)!;
  expect(clerkScene(heard, CLERK, now)).toBeNull();
  expect(clerkScene(heard, CLERK, next)).toBe("later");
  expect(hearClerk(heard, present, 3, entries)).toBe(heard);
  expect(readClerk(heard, 2, entries)).toEqual(heard);
  expect(readClerk(heard, 1, entries)).toBeNull();
  expect(readClerk(heard, 2, [])).toBeNull();
  expect(clerkScene(hearClerk(null, present, 4, entries), CLERK, { day: 5, hour: 12 })).toBe("late");
  expect(clerkEnd(hearClerk(null, present, 5, entries))).toBeNull();
});

test("pleading needs a separate visit, and each answer persists across a night without changing the evidence", () => {
  const story = hearClerk(null, present, 1, entries)!;
  expect(clerkScene(story, CLERK, { day: 1, hour: 19 })).toBeNull();
  expect(clerkScene(story, CLERK, now)).toBe("present");
  const promise = answerClerk(story, CLERK, now, "plead", false);
  expect(answerClerk(promise, CLERK, now, "ask", true)).toBe(promise);
  expect(answerClerk(promise, SHOPKEEPER, { day: 5, hour: 12 }, "ask", true)).toBe(promise);
  for (const [choice, result] of [["work", "work"], ["decline", "decline"], ["ask", "refused"], ["ask", "stay"]] as const) {
    const r = choice === "ask" ? answerClerk(promise, SHOPKEEPER, now, choice, result === "stay") : answerClerk(story, CLERK, now, choice, false);
    expect(clerkScene(readClerk(r, 3, entries), CLERK, next)).toBe(result);
    expect(clerkEnd(r)).toBe(result);
    expect(answerClerk(r, CLERK, next, "work", true)).toBe(r);
  }
  expect(entries).toEqual([note("saw", witness(CLERK))]);
});
