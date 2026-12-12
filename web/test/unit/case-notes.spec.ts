import { expect, test } from "@playwright/test";
import { interview, readCaseNotes, weigh } from "../../src/page/case-notes.ts";
import { readNotebook } from "../../src/page/notebook.ts";

test("the boat, the repair date and a figure with a pole cannot identify the boat that struck the rail", () => {
  for (const other of [null, "repair", "pole", "timber", "water", "overflow"] as const) {
    expect(weigh("scratches", other).holds).toBe("open");
  }
  expect(weigh("scratches", "impact")).toEqual({ holds: "limited", why: "impact" });
  expect(weigh("repair", "impact").holds).toBe("limited");
  expect(weigh("pole", "scratches").why).toBe("pole");
  expect(weigh("lamp", "water").why).toBe("lamp");
});

test("only the selected witness can place the water on the deck or the man on the bridge", () => {
  expect(weigh("water", "timber").holds).toBe("open");
  expect(weigh("water", "overflow").holds).toBe("limited");
  expect(weigh("overflow", null).holds).toBe("limited");
  expect(weigh("print", "wine").holds).toBe("open");
  expect(weigh("print", "crossing").why).toBe("shoe");
  expect(weigh("crossing", null)).toEqual({ holds: "limited", why: "crossing" });
});

test("two acquired sources may share an entry, while hearsay and foreign save references are left out", () => {
  const text = { zh: "甲", en: "A" };
  const seen = { kind: "seen" };
  const who = { ...text, id: "gengfu" };
  const source = { kind: "heard", who, how: "saw" };
  const entries = readNotebook({ notebook: [{ id: "n1", text, source: seen, observations: [
    { kind: "print", text, source: seen }, { kind: "crossing", text, source },
    { kind: "overflow", text, source: { ...source, how: "heard" } }, { kind: "guess", text, source },
  ] }] });
  const notes = entries?.flatMap((entry) => entry.observations ?? []) ?? [];
  expect(notes.map((note) => [note.entry, note.kind])).toEqual([["n1", "print"], ["n1", "crossing"]]);
  expect(notes.map(interview)).toEqual([null, { part: "crossing", who: text }]);
  const witness = notes[1]!;
  expect(interview({ ...witness, kind: "lamp" })).toBeNull();
  expect(interview({ ...witness, source: { kind: "seen" } })).toBeNull();
  expect(interview({ ...witness, source: { kind: "heard", how: "heard", whoId: "gengfu", who, via: null } })).toBeNull();
  const draft = { first: "certain", other: "crossing", answer: "limited" };
  expect(readCaseNotes({ print: draft, lamp: draft }, notes)).toEqual({ print: draft });
  expect(readCaseNotes({ print: draft }, notes.slice(0, 1))).toEqual({ print: { first: "certain", other: null, answer: null } });
  expect(readCaseNotes({ print: { ...draft, first: "invalid" } }, notes)).toEqual({});
  expect(readCaseNotes(null, notes)).toEqual({});
});
