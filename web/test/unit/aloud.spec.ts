import { expect, test } from "@playwright/test";
import { aloudShow, readingMs } from "../../src/page/aloud.ts";
import type { CoreEvent } from "../../src/shared/protocol.ts";

// What people say aloud over the map: the three lines of the scene where the clan book is put right, and the two at the meal. The lines are the
// core's; the page says them one after another, each long enough to be read.

const n = (zh: string, en: string): { zh: string; en: string } => ({ zh, en });

const BOOK = [
  { npc: "zuzhang", ...n("上回修桥，李家出竹六十根。族簿漏记，今日补上。", "When the bridge was last mended, the Li family gave sixty poles of bamboo. The book left it out. It is written in today.") },
  { npc: "li_laotai", ...n("……老头子要是能听见这一句，该多好。", "...I wish my husband had lived to hear that.") },
  { npc: "zhou_zhanggui", ...n("早该补了。当年是周某看见了没言语。", "It should have been done long ago. I saw it was missing, and I said nothing.") },
];
const TABLE = [
  { npc: "li_laotai", ...n("这杯我喝。", "I will drink to this.") },
  { npc: "zhou_zhanggui", ...n("往后两家走动走动。", "Let the two houses call on each other again.") },
];

const ctx = (lang: "zh" | "en" = "zh") => ({
  nameOf: (id: string) => n(`名-${id}`, `name-${id}`),
  hasPlace: (id: string) => id === "p_teahouse",
  lang,
});

const event = (kind: string, rest: Record<string, unknown>): CoreEvent => ({ kind, tick: 7, ...rest }) as CoreEvent;
const mended = (rest: Record<string, unknown> = {}) => event("book_mended", { venue: "p_teahouse", seen: true, named: 9, lines: BOOK, ...rest });

test.describe("what is said aloud in the town", () => {
  test("the scene of the clan book is its title and then its three lines, at the teahouse, each held as long as it takes to read", () => {
    const show = aloudShow(mended(), ctx());
    expect(show).toMatchObject({ id: "book_mended", skippable: true, spoken: true });
    expect(show!.stops.map((stop) => stop.caption)).toEqual([
      { key: "quarrel.scene.title", style: "title" },
      ...BOOK.map((line) => ({ key: "dialogue.says", names: { name: n(`名-${line.npc}`, `name-${line.npc}`), text: n(line.zh, line.en) } })),
    ]);
    for (const stop of show!.stops) expect(stop.at).toEqual({ place: "p_teahouse" });
    expect(show!.stops.slice(1).map((stop) => stop.hold)).toEqual(BOOK.map((line) => readingMs(line.zh, "zh")));
    expect(aloudShow(mended(), ctx("en"))!.stops.slice(1).map((stop) => stop.hold)).toEqual(BOOK.map((line) => readingMs(line.en, "en")));
  });

  test("the lines of the meal are said the same way, with no title", () => {
    const show = aloudShow(event("feast", { venue: "p_teahouse", named: 8, lines: TABLE }), ctx());
    expect(show).toMatchObject({ id: "feast", skippable: true, spoken: true });
    expect(show!.stops.map((stop) => stop.caption?.key)).toEqual(["dialogue.says", "dialogue.says"]);
  });

  test("nothing is said where the manager was not there, where the event has no lines, or for any other event", () => {
    expect(aloudShow(mended({ seen: false }), ctx())).toBeNull();
    expect(aloudShow(mended({ seen: undefined }), ctx())).toBeNull();
    expect(aloudShow(mended({ lines: [] }), ctx())).toBeNull();
    // A meal of a core that sends no lines is the meal it was.
    expect(aloudShow(event("feast", { venue: "p_teahouse", named: 8 }), ctx())).toBeNull();
    expect(aloudShow(event("feast", { venue: "p_teahouse", lines: [{ npc: "a" }, { zh: "x", en: "y" }, "nope"] }), ctx())).toBeNull();
    expect(aloudShow(event("spoke", { venue: "p_teahouse", lines: TABLE }), ctx())).toBeNull();
  });

  test("a place the town does not have, or none, is the whole town", () => {
    for (const venue of ["p_nowhere", null]) {
      const show = aloudShow(event("feast", { venue, lines: TABLE }), ctx());
      expect(show!.stops.map((stop) => stop.at)).toEqual(["town", "town"]);
    }
  });

  test("a line is read at the pace of its language, and never in less than a moment", () => {
    expect(readingMs("好。", "zh")).toBeGreaterThanOrEqual(2500);
    expect(readingMs("一二三四五六七八九十一二三四五六七八九十", "zh")).toBeGreaterThan(5000);
    expect(readingMs(BOOK[0]!.en, "en")).toBeGreaterThan(readingMs(BOOK[1]!.en, "en"));
    expect(readingMs(BOOK[0]!.en, "en")).toBeGreaterThan(6000);
  });
});
