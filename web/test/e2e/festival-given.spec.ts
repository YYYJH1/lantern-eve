import type { Page } from "@playwright/test";
import { expect, type LanternPage, test } from "../support/fixtures.ts";
import {
  advance,
  type Case,
  CASES,
  festival,
  GIVEN_NIGHT,
  HALF_SETTLED,
  loadFinished,
  namedAt,
  type Night,
  nightFrame,
  NOTHING_SETTLED,
  openArrangements,
  openNight,
  rowsOf,
  SLIGHTED,
  words,
} from "../support/festival.ts";
import * as fake from "../support/slice.ts";

// The night with what the player gave out, on a page of fake frames: the words over the map, who stands at the main lantern and the rows of the ending page
// for each way of giving the lantern, a night with everything given, a night on which a family stayed away, the night that stays on the map behind the ending
// page, and the sheet of tonight's arrangements that the slip of the last night opens.
test.use({ map: true });

const full = CASES.find((c) => c.name === "full") as Case;
const apart = CASES.find((c) => c.name === "no-peace-bridge-mended") as Case;

type Spot = { id: string; x: number; y: number; part: string };
type Row = { npc: string | null; id: string | null; text: string; ringed: boolean };

/** The words of each span of the night that has some, in the order of the spans, each read in the middle of its span. */
async function captionsOf(page: Page): Promise<Array<[string, string]>> {
  const { timeline } = await festival(page);
  const spans = (timeline.captions as Array<{ kind: string; from: number; until: number }>).slice().sort((a, b) => a.from - b.from);
  const said: Array<[string, string]> = [];
  let now = 0;
  for (const span of spans) {
    const at = span.from + (span.until - span.from) * 0.6;
    await advance(page, (at - now) * 1000);
    now = at;
    await expect.poll(() => words(page), { message: `the words of the ${span.kind} span` }).not.toBeNull();
    said.push([span.kind, (await words(page)) ?? ""]);
  }
  return said;
}

/** Who stands at the main lantern to light it and who beside it, and how far the lighters stand from it, in cells. */
async function atTheLantern(page: Page): Promise<{ lighters: string[]; beside: string[]; reach: number }> {
  const { plan, stage } = await festival(page);
  const lantern = plan.lantern as { x: number; y: number };
  const lighters = stage?.lighters ?? [];
  const beside = Object.entries(stage?.parts ?? {})
    .filter(([, part]) => part === "beside")
    .map(([id]) => id)
    .sort();
  const spots = (plan.cast as Spot[]).filter((a) => lighters.includes(a.id));
  return { lighters, beside, reach: Math.max(0, ...spots.map((a) => Math.hypot(a.x - lantern.x, a.y - lantern.y) / 32)) };
}

const rowsOnPage = (page: Page): Promise<Row[]> =>
  page.getByTestId("epilogue-line").evaluateAll((rows) =>
    rows.map((row) => ({ npc: row.getAttribute("data-npc"), id: row.getAttribute("data-entry"), text: row.querySelector(".epilogue-text")?.textContent ?? "", ringed: row.querySelector(".epilogue-given svg") !== null })),
  );

/** The rows that the ending page has to show after a night, in the language asked for. */
const expected = (night: Night, lang: "zh" | "en"): Row[] => rowsOf(night).map((row) => ({ npc: row.npc, id: row.id, text: row.text[lang], ringed: row.id.startsWith("given:") }));

/** A night played to its first second, with the epilogue of what was done in it. */
const open = (lantern: LanternPage, c: Case, night: Night) => openNight(lantern, c, "zh", "dark", { night, epilogue: rowsOf(night) });

const drawn = (page: Page) =>
  page.evaluate(() => {
    const d = window.__lantern.view.drawing();
    return { staying: d.staying, away: d.away, people: d.people.length };
  });

const updates = (page: Page): Promise<number> => page.evaluate(() => window.__lantern.festival.stats().staying ?? 0);

/**
 * What the host sends for a game that goes back to before its end: a load of a save that was made before it, or a recording that is moved back. The page
 * is reset and the frame of that tick has no ending; a load is then reported done.
 */
function goBack(page: Page, loaded: boolean): Promise<void> {
  return page.evaluate((save) => {
    const client = window.__lantern.client as unknown as { onMessage(message: unknown): void };
    const state = window.__lantern.client.state;
    const { ending: _over, ...frame } = state.frame as Record<string, unknown>;
    client.onMessage({ type: "reset", seed: state.seed ?? 7, scenario: state.scenario ?? "bridge" });
    client.onMessage({ type: "frame", tick: 9120, advanced: false, frame: { ...frame, time: { day: 5, hour: 13, minute: 0, phase: "day" } }, events: [], clock: { paused: true, rate: [1, 1] } });
    if (save) client.onMessage({ type: "loaded", info: { id: 2, name: "before", tick: 9120, hash: "h", savedHash: "h", match: true, hashesChecked: 1, reissued: 0, cancelledOpen: 0 } });
  }, loaded);
}

test.describe("who lights the main lantern", () => {
  const games = [
    {
      name: "Granny Li",
      night: { given: true, lighter: ["li_laotai"], beside: ["zhou_zhanggui"] },
      light: "李老太点亮了主灯，周掌柜在一旁扶着灯架。",
      lighters: ["li_laotai"],
      beside: ["zhou_zhanggui"],
    },
    {
      name: "Li Er",
      night: { given: true, lighter: ["li_er"], beside: ["li_laotai", "zhou_zhanggui"] },
      light: "李二点亮了主灯，李老太和周掌柜站在两旁。",
      lighters: ["li_er"],
      beside: ["li_laotai", "zhou_zhanggui"],
    },
    { name: "nobody", night: {}, light: "李老太和周掌柜一同点亮了主灯。", lighters: ["li_laotai", "zhou_zhanggui"], beside: [] },
  ] as const;

  test("the same night with the lantern given to Granny Li, to Li Er and to nobody: the words, who stands at the lantern, the closing line and the rows of the ending page agree in each, and the three differ", async ({ lantern }) => {
    test.setTimeout(300_000);
    const page = lantern.page;
    const seen: string[] = [];
    for (const game of games) {
      const night = game.night as Night;
      await open(lantern, full, night);
      const there = await atTheLantern(page);
      expect(there.lighters, game.name).toEqual(game.lighters);
      expect(there.beside, game.name).toEqual(game.beside);
      expect(there.reach, `${game.name}: the lighters stand at the lantern`).toBeLessThanOrEqual(1.3);
      const said = await captionsOf(page);
      expect(said, game.name).toEqual([
        ["open", "第五天夜里，灯会开始了。"],
        ["light", game.light],
        ["close", "游灯的队伍过了石桥。这一晚，李、周两家的灯挂在了一处。"],
      ]);
      await page.getByTestId("director-skip").click();
      await expect(page.getByTestId("ending")).toBeVisible();
      const rows = await rowsOnPage(page);
      expect(rows, game.name).toEqual(expected(night, "zh"));
      expect(rows.filter((row) => row.ringed).map((row) => row.npc)).toEqual(night.given === true ? [...game.lighters] : []);
      seen.push(JSON.stringify([said, there.lighters, there.beside, rows]));
    }
    expect(new Set(seen).size).toBe(games.length);
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("a night with everything given", () => {
  test("has a line for each thing in turn, plays to its end by itself, and its ending page rings the names of those who had something to do", async ({ lantern }) => {
    test.setTimeout(240_000);
    const page = lantern.page;
    const night: Night = { ...GIVEN_NIGHT, named: namedAt({ zhou_dalang: "east", zhou_huoji: "west" }) };
    await open(lantern, full, night);
    const { stage, timeline } = await festival(page);
    expect(stage?.lighters).toEqual(["li_er"]);
    // one lamp to a stall: two stalls in front, and two behind with two holders to each
    expect(stage?.lamps).toBe(4);
    expect(Object.keys(stage?.parts ?? {})).toHaveLength(20);
    expect(stage?.parts).toMatchObject({ shitou: "leader", gengfu: "gong", sishu_xiansheng: "speaker", li_xiaomei: "programme", zhou_erlang: "programme", xiao_man: "programme", cha_laoban: "stall", zhou_niangzi: "stall", zhangfang: "stall", mujiang: "stall", miaozhu: "stall", old_he: "stall" });
    expect(await captionsOf(page)).toEqual([
      ["open", "第五天夜里，灯会开始了。"],
      ["stalls", "集市上，茶馆老板娘、周娘子、账房、木匠、庙祝、船夫老何的摊子都点了灯。"],
      ["lead", "石头提着头灯走在最前头，更夫敲着锣跟在后面。"],
      ["light", "李二点亮了主灯，李老太和周掌柜站在两旁。"],
      ["words", "私塾先生：「愿咱们澄溪镇，灯是亮的，话是真的。」"],
      ["act", "祠堂前开了场。李家小妹头一个唱，唱到一半忘了词，台下有人接了上去。"],
      ["close", "游灯的队伍过了石桥。这一晚，李、周两家的灯挂在了一处。"],
    ]);
    await advance(page, (timeline.duration as number) * 1000);
    await expect(page.getByTestId("ending")).toBeVisible();
    await expect(page.getByTestId("director")).toHaveCount(0);
    expect(await rowsOnPage(page)).toEqual(expected(night, "zh"));
    expect(lantern.pageErrors).toEqual([]);
  });

  test("on which the family without a part stayed away says so at the lantern, in the closing line and in that family's row", async ({ lantern }) => {
    test.setTimeout(240_000);
    const page = lantern.page;
    const night: Night = { given: true, lighter: ["li_laotai"], beside: [], gong: "gengfu", slighted: "fam_zhou", stalls: [{ npc: "cha_laoban", row: "front" }] };
    await open(lantern, apart, night);
    const there = await atTheLantern(page);
    expect(there.lighters).toEqual(["li_laotai"]);
    expect(there.beside).toEqual([]);
    expect(await captionsOf(page)).toEqual([
      ["open", "第五天夜里，灯会开始了。"],
      ["stalls", "集市上，茶馆老板娘的摊子点了灯。"],
      ["lead", "更夫敲着锣，走在灯队最前头。"],
      ["light", "李老太点亮了主灯。周家的人一个也没来。"],
      ["close", "石桥修好了，灯队过了河。周家门口的灯，亮了一夜。"],
    ]);
    await page.getByTestId("director-skip").click();
    await expect(page.getByTestId("ending")).toBeVisible();
    const rows = await rowsOnPage(page);
    expect(rows).toEqual(expected(night, "zh"));
    expect(rows.find((row) => row.npc === "zhou_zhanggui")?.id).toBe("slighted");
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the clerk of the Zhou shop on the ending page", () => {
  const SAID = {
    id: "n_said",
    text: { zh: "李二昨晚在桥边。", en: "Li Er was at the bridge last night." },
    source: { kind: "heard", who: { zh: "周家伙计", en: "Zhou's clerk", id: "zhou_huoji" }, how: "saw" },
    at: null,
    marks: [],
    chain: [],
    case_role: "account",
  };
  const clerk = { publicDay: 1, heard: 1, way: "present", believed: true, decision: null, decided: null };

  test("has a story of its own once the shop has heard the manager, and then no line in the list but one of the night", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern, nightFrame(full));
    const everybody = rowsOf({}).map((row) => row.npc);
    // The shop never heard: the clerk is one of the list.
    await loadFinished(page, full, { notebook: [SAID] }, {}, rowsOf({}));
    await expect(page.getByTestId("ending")).toBeVisible();
    await expect(page.getByTestId("clerk-end")).toHaveCount(0);
    expect((await rowsOnPage(page)).map((row) => row.npc)).toEqual(everybody);
    await loadFinished(page, full, { notebook: [SAID] }, { clerk }, rowsOf({}));
    await expect(page.getByTestId("clerk-end")).toBeVisible();
    expect((await rowsOnPage(page)).map((row) => row.npc)).toEqual(everybody.filter((npc) => npc !== "zhou_huoji"));
    // A stall that night is the player's own doing, and is told all the same.
    const stall: Night = { given: true, stalls: [{ npc: "zhou_huoji", row: "front" }] };
    await loadFinished(page, full, { notebook: [SAID] }, { clerk }, rowsOf(stall));
    await expect(page.locator('[data-testid="epilogue-line"][data-npc="zhou_huoji"]')).toHaveAttribute("data-entry", "given:front");
    await expect(page.getByTestId("clerk-end")).toBeVisible();
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the night that stays on the map", () => {
  /** A night seen to the ending page, by playing to its end or by skipping it on the way, and put away for a look at the town. */
  async function watched(lantern: LanternPage, how: "played" | "skipped"): Promise<number> {
    await openNight(lantern, full, "en", "dark", { night: GIVEN_NIGHT });
    const page = lantern.page;
    const { timeline } = await festival(page);
    const duration = timeline.duration as number;
    if (how === "played") await advance(page, (duration + 1) * 1000);
    else {
      await advance(page, 8000);
      await page.getByTestId("director-skip").click();
    }
    await expect(page.getByTestId("ending")).toBeVisible();
    return duration;
  }

  /** The town's own people are there again and nothing of the night is left. */
  async function gone(page: Page): Promise<void> {
    await expect.poll(async () => (await drawn(page)).staying).toBe(false);
    await expect.poll(async () => (await drawn(page)).away).toBe(false);
    // the people of the town come with the first frame of it that the map draws
    await expect.poll(async () => (await drawn(page)).people).toBeGreaterThan(0);
  }

  test("is there when the player goes back to the town, at its last second and with the town's people put away, moving only while it can be seen and at most twenty times a second", async ({ lantern }) => {
    test.setTimeout(240_000);
    const page = lantern.page;
    const duration = await watched(lantern, "played");
    // the ending page covers the map: nothing is brought up to date behind it
    await page.waitForTimeout(300);
    const covered = await updates(page);
    await page.waitForTimeout(800);
    expect(await updates(page)).toBe(covered);
    await page.getByTestId("ending-back").click();
    await expect(page.getByTestId("ending")).toHaveCount(0);
    expect(await drawn(page)).toMatchObject({ staying: true, away: true });
    const { stage } = await festival(page);
    expect(stage?.seconds).toBeCloseTo(duration, 6);
    expect(stage?.bearers).toBeGreaterThan(0);
    const from = await updates(page);
    await page.waitForTimeout(1000);
    const made = (await updates(page)) - from;
    expect(made).toBeGreaterThanOrEqual(1);
    expect(made).toBeLessThanOrEqual(22);

    // the name of a person of the picture comes over them while the pointer is on them
    const who = await page.evaluate(() => {
      const cast = window.__lantern.festival.stats().plan?.cast ?? [];
      const map = document.querySelector('[data-testid="map"]') as Element;
      const box = map.getBoundingClientRect();
      for (const actor of cast) {
        // somebody who stands by themselves, where nothing of the page lies over the map
        if (cast.some((other) => other !== actor && Math.abs(other.x - actor.x) <= 30 && Math.abs(other.y - actor.y) <= 70)) continue;
        const at = window.__lantern.view.camera.project(actor.x, actor.y - 20);
        if (document.elementFromPoint(box.left + at.x, box.top + at.y)?.tagName !== "CANVAS") continue;
        return { name: window.__lantern.play.scene?.cast.find((p) => p.id === actor.id)?.name.en ?? "", x: at.x, y: at.y };
      }
      return null;
    });
    expect(who).not.toBeNull();
    await page.getByTestId("map").hover({ position: { x: who?.x ?? 0, y: who?.y ?? 0 } });
    await expect.poll(() => page.evaluate(() => window.__lantern.view.drawing().nameTags.map((tag) => tag.name))).toEqual([who?.name]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("keeps the river still for a player who asked for less motion", async ({ lantern }) => {
    test.setTimeout(240_000);
    const page = lantern.page;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await watched(lantern, "skipped");
    await page.getByTestId("ending-back").click();
    await expect(page.getByTestId("ending")).toHaveCount(0);
    expect(await drawn(page)).toMatchObject({ staying: true, away: true });
    const from = await updates(page);
    await page.waitForTimeout(1000);
    expect(await updates(page)).toBe(from);
  });

  test("goes with a new game", async ({ lantern }) => {
    test.setTimeout(240_000);
    const page = lantern.page;
    await watched(lantern, "skipped");
    await page.getByTestId("ending-back").click();
    expect((await drawn(page)).staying).toBe(true);
    await page.getByTestId("ending-tab").click();
    await page.getByTestId("ending-new").click();
    await expect(page.getByTestId("ending")).toHaveCount(0);
    await expect(page.getByTestId("ending-tab")).toHaveCount(0);
    await gone(page);
    expect(lantern.pageErrors).toEqual([]);
  });

  for (const [what, loaded] of [["a save from before the ending that is loaded", true], ["a recording that is moved back", false]] as const) {
    test(`goes with ${what}`, async ({ lantern }) => {
      test.setTimeout(240_000);
      const page = lantern.page;
      await watched(lantern, "played");
      await page.getByTestId("ending-back").click();
      expect((await drawn(page)).staying).toBe(true);
      await goBack(page, loaded);
      await expect(page.getByTestId("ending-tab")).toHaveCount(0);
      await gone(page);
      expect(lantern.pageErrors).toEqual([]);
    });
  }
});

test.describe("the sheet of tonight's arrangements", () => {
  const row = (page: Page, id: string) => page.locator(`[data-testid="tonight-row"][data-row="${id}"]`);
  const holding = (page: Page): Promise<boolean> => page.evaluate(() => window.__lantern.play.hold.active);

  test("is opened from the slip by the pointer and by the keyboard, has a row of each kind, holds the world while it is up, and gives the focus back", async ({ lantern }) => {
    test.setTimeout(180_000);
    const page = lantern.page;
    await openArrangements(lantern, HALF_SETTLED, "zh", "dark");
    // the days after the first have a board, without which nothing is ever run on
    await fake.feedFrame(page, { board: fake.boardKey() });
    const slip = page.getByTestId("tonight-open");
    const sheet = page.getByTestId("tonight-sheet");
    // the sheet is no action of the task: there is still the button that runs the day on to the night
    await expect(slip).toHaveText("看今晚的安排");
    await expect(page.getByTestId("btn-skip")).toBeVisible();
    await expect(page.getByTestId("task-do")).toHaveCount(0);

    await slip.click();
    await expect(sheet).toBeVisible();
    expect(await holding(page)).toBe(true);
    await expect(sheet.getByRole("heading")).toHaveText("今晚的安排");
    await expect(page.getByTestId("tonight-row")).toHaveCount(6);
    expect(await page.getByTestId("tonight-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-row")))).toEqual(["light", "lead", "speak", "front", "back", "slots"]);
    await expect(row(page, "light").getByTestId("tonight-has")).toHaveText("李二");
    await expect(row(page, "lead").getByTestId("tonight-none")).toHaveText("还没定。不另请人的话，由更夫领队。");
    await expect(row(page, "lead").getByTestId("tonight-asked")).toContainText("石头开口要过");
    await expect(row(page, "speak").getByTestId("tonight-none")).toHaveText("还没定。没人上台，就省了这一段。");
    await expect(row(page, "speak").getByTestId("tonight-asked")).toHaveCount(0);
    await expect(row(page, "front").getByTestId("tonight-has")).toHaveText("茶馆老板娘");
    await expect(row(page, "front").getByTestId("tonight-left")).toHaveAttribute("data-left", "1");
    await expect(row(page, "front").getByTestId("tonight-left")).toHaveText("还剩一个");
    await expect(row(page, "back").getByTestId("tonight-has")).toHaveText("账房、木匠");
    await expect(row(page, "slots").getByTestId("tonight-has")).toHaveText("第一位 李家小妹");
    await expect(page.getByTestId("tonight-note")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    expect(await holding(page)).toBe(false);
    await expect(slip).toBeFocused();
    await expect(page.getByTestId("btn-skip")).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(sheet).toBeVisible();
    // Tab goes round the buttons of the sheet and, past the last of them, to the browser's own (the body): never to the page under it
    const reached = new Set<string>();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      reached.add(
        await page.evaluate(() => {
          const at = document.activeElement;
          if (at === null || at === document.body) return "outside the page";
          return at.closest('[data-testid="tonight-sheet"]') === null ? `under the sheet: ${at.getAttribute("data-testid") ?? at.tagName}` : (at.getAttribute("data-testid") ?? at.tagName);
        }),
      );
    }
    expect([...reached].filter((where) => where.startsWith("under the sheet"))).toEqual([]);
    expect([...reached]).toEqual(expect.arrayContaining(["tonight-close", "tonight-go"]));
    await page.getByTestId("tonight-close").click();
    await expect(sheet).toHaveCount(0);
    expect(await holding(page)).toBe(false);
    await expect(slip).toBeFocused();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("says what the families stand to lose, in one note at the most", async ({ lantern }) => {
    test.setTimeout(180_000);
    const page = lantern.page;
    await openArrangements(lantern, NOTHING_SETTLED, "zh", "light");
    await page.getByTestId("tonight-open").click();
    const note = page.getByTestId("tonight-note");
    await expect(note).toHaveAttribute("data-note", "apart");
    await expect(note).toHaveText("两家还没和好。要是把主灯交给其中一家，另一家今晚也得有份差事、摊位或者节目，不然未必肯来。");
    await expect(row(page, "light").getByTestId("tonight-none")).toHaveText("还没定。不另请人的话，由族长来点。");
    const player = await fake.playerOf(page);
    await fake.feedFrame(page, { player: { ...player, tonight: SLIGHTED } });
    await expect(note).toHaveCount(1);
    await expect(note).toHaveAttribute("data-note", "slighted");
    await expect(note).toHaveText("主灯给了李家，周家今晚什么也没有。这样下去，周家的灯不会出门。");
    await expect(row(page, "back").getByTestId("tonight-left")).toHaveText("都有人了");
    // the families have made peace and nobody is chosen: the two heads light it, and there is nothing to warn of
    await fake.feedFrame(page, { player: { ...player, tonight: { ...NOTHING_SETTLED, together: true } } });
    await expect(row(page, "light").getByTestId("tonight-none")).toHaveText("还没定。不另请人的话，由李老太和周掌柜一同来点。");
    await expect(note).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("closes at the button under a person who asked, and the manager walks there", async ({ lantern }) => {
    test.setTimeout(180_000);
    const page = lantern.page;
    await openArrangements(lantern, HALF_SETTLED, "en", "dark");
    await page.getByTestId("tonight-open").click();
    await page.locator('[data-testid="tonight-asked"][data-npc="zhou_erlang"]').getByTestId("tonight-go").click();
    await expect(page.getByTestId("tonight-sheet")).toHaveCount(0);
    expect(await holding(page)).toBe(false);
    const order = (await fake.sentSoFar(page)).at(-1) as Record<string, unknown>;
    const where = await page.evaluate(() => {
      const them = window.__lantern.play.view?.people.find((p) => p.id === "zhou_erlang");
      return them === undefined ? null : { x: them.x, y: them.y };
    });
    expect(where).not.toBeNull();
    // a walk to where they stand, or a talk at once where they are within reach
    if (order.type === "talk") expect(order.npc).toBe("zhou_erlang");
    else expect(order).toMatchObject({ type: "move", ...where });
    expect(lantern.pageErrors).toEqual([]);
  });

  test("keeps its title, the corner and the note in a low window, and the rows scroll between them", async ({ lantern }) => {
    test.setTimeout(180_000);
    const page = lantern.page;
    await openArrangements(lantern, SLIGHTED, "en", "dark", { width: 1200, height: 420 });
    await page.getByTestId("tonight-open").click();
    const body = page.locator(".tonight-body");
    expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    const fixed = [page.getByTestId("tonight-close"), page.getByTestId("tonight-sheet").getByRole("heading"), page.getByTestId("tonight-note")];
    for (const part of fixed) await expect(part).toBeInViewport({ ratio: 1 });
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(row(page, "slots")).toBeInViewport();
    for (const part of fixed) await expect(part).toBeInViewport({ ratio: 1 });
    expect(lantern.pageErrors).toEqual([]);
  });

  test("is not offered where the frame has no night or the parade has no way to go, and puts itself away when the way is lost", async ({ lantern }) => {
    test.setTimeout(180_000);
    const page = lantern.page;
    await openArrangements(lantern, HALF_SETTLED, "en", "dark");
    await page.getByTestId("tonight-open").click();
    await expect(page.getByTestId("tonight-sheet")).toBeVisible();
    const player = await fake.playerOf(page);
    await fake.feedFrame(page, { player: { ...player, tonight: { ...HALF_SETTLED, way: "none" } } });
    await expect(page.getByTestId("tonight-sheet")).toHaveCount(0);
    await expect(page.getByTestId("tonight-open")).toHaveCount(0);
    expect(await holding(page)).toBe(false);
    const { tonight: _gone, ...old } = player;
    await fake.feedFrame(page, { player: old });
    await expect(page.getByTestId("tonight-open")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});
