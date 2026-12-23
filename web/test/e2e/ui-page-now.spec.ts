import type { Page } from "@playwright/test";
import { en } from "../../src/i18n/en.ts";
import { zh } from "../../src/i18n/zh.ts";
import { MIN_WINDOW } from "../../src/page/ui/window.ts";
import { CASES, endingOf, nightFrame, REVEAL } from "../support/festival.ts";
import { expect, test } from "../support/fixtures.ts";
import { openTheNote } from "../support/note.ts";
import * as fake from "../support/slice.ts";
import * as stmt from "../support/statement.ts";

// What the page shows of the frame and where a sheet stands in the player's way, on fake frames (and the story of the lost lantern, which
// runs by itself): what was said of the night in the head of the talk, the notes that have been told before, the one who owns up in a
// hearing, the old quarrel between the two families, the names of friends waited for, the night's button to rest, the acts that ask first,
// the small lines under the numbers of the board, the headings of the ending page, and what the phrase at the foot of a paper covers.

const n = (zh: string, en: string): { zh: string; en: string } => ({ zh, en });

/** The keys of `player.talk` of the frame on screen, with these laid over them. */
async function talkKeys(page: Page, keys: Record<string, unknown>): Promise<void> {
  const player = await fake.playerOf(page);
  await fake.feedFrame(page, { player: { ...player, talk: { ...(player.talk as Record<string, unknown>), ...keys } } });
}

const ACCOUNT = n(
  "栏杆怎么断的，我不晓得。那晚我没出门，灯亮到半夜，庙祝瞧得见。",
  "Don't know how the railing broke. I was in all night. My lamp was lit till midnight. The temple keeper could see it.",
);

test.describe("what was said of that night", () => {
  test("stands in the head of the talk once it is on record, two lines at most, and stays while a note is picked", async ({ lantern }) => {
    const page = lantern.page;
    await page.setViewportSize(MIN_WINDOW);
    await fake.openFirstDay(lantern);
    await fake.startTalk(page, "old_he");
    const line = page.getByTestId("talk-account");
    await expect(line).toHaveCount(0);
    await talkKeys(page, { account: ACCOUNT });
    await expect(line).toBeVisible();
    await expect(line).toContainText("Said of that night");
    await expect(line).toContainText("The temple keeper could see it.");
    await expect(page.getByTestId("talk-head").getByTestId("talk-account")).toHaveCount(1);
    const tall = () => line.evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    expect(await tall()).toBeLessThanOrEqual(2.05);
    // A longer account is cut at two lines, and the whole of it is read on the line's title.
    const long = n(ACCOUNT.zh.repeat(3), `${ACCOUNT.en} ${ACCOUNT.en} ${ACCOUNT.en}`);
    await talkKeys(page, { account: long });
    expect(await tall()).toBeLessThanOrEqual(2.05);
    await expect(line).toHaveAttribute("title", long.en);
    await talkKeys(page, { account: ACCOUNT });
    await page.getByTestId("verb-tell").click();
    await expect(page.getByTestId("picker-tell")).toBeVisible();
    await expect(line).toBeInViewport({ ratio: 0.99 });
  });
});

test.describe("a note that has been told", () => {
  test("has the mark, stands after the ones not told yet, and can still be told", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.startTalk(page, "li_laotai");
    const player = await fake.playerOf(page);
    const offers = player.offers as Record<string, Array<{ body: { entry: string } }>>;
    const tell = offers.tell!.map((offer) => (["n_scrape", "n_clerk"].includes(offer.body.entry) ? { ...offer, told: true } : offer));
    await fake.feedFrame(page, { player: { ...player, offers: { ...offers, tell } } });
    await page.getByTestId("verb-tell").click();
    const options = page.getByTestId("picker-tell").getByTestId("picker-option");
    await expect(options).toHaveCount(4);
    expect(await options.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.id))).toEqual(["n_broke", "n_boat", "n_scrape", "n_clerk"]);
    await expect(options.nth(0).getByTestId("picker-mark")).toHaveCount(0);
    await expect(options.nth(1).getByTestId("picker-mark")).toHaveCount(0);
    await expect(options.nth(2).getByTestId("picker-mark")).toHaveText("told");
    await expect(options.nth(3).getByTestId("picker-mark")).toHaveText("told");
    await options.nth(2).click();
    expect((await fake.sentSoFar(page)).at(-1)).toMatchObject({ type: "tell", entry: "n_scrape", how: "faithful" });
  });
});

test.describe("a hearing where somebody owns up", () => {
  const lastId = async (page: Page): Promise<string> => String((await fake.sentSoFar(page)).at(-1)?.action_id);

  test("says so first in the result", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern, { statement: stmt.readyKey() });
    await fake.recordSent(page);
    await page.getByTestId("btn-notebook").click();
    await page.getByTestId("workspace-tab-statement").click();
    await page.getByTestId("statement-state").click();
    await page.getByTestId("statement-confirm").click();
    const id = await lastId(page);
    const stated = { kind: "stated", tick: 900, venue: "p_teahouse", named: 8, accepted: 7, percent: 88, elder: 2, proof: true, told: true, wrong: [], owned: "old_he", audience: stmt.AUDIENCE };
    await fake.feedFrame(page, { statement: stmt.readyKey({ can_state: false, why_not: stmt.WHY_USED, used_today: true, last: stmt.LAST_TOLD }) }, [{ kind: "action_ack", tick: 8, action_id: id, result: "applied", reason: null }, stated]);
    const owned = page.getByTestId("stated-owned");
    await expect(owned).toHaveText("Boatman He owned up in front of everyone.");
    expect(await page.getByTestId("stated-verdict").evaluate((verdict) => (verdict.firstElementChild as HTMLElement).dataset.testid)).toBe("stated-owned");
    await expect(page.getByTestId("stated-result")).toBeVisible();
  });
});

test.describe("a reading that names somebody who has owned up", () => {
  test("rests on what they owned up to, where it is asked how the manager knows", async ({ lantern }) => {
    const page = lantern.page;
    const owned = {
      id: "n_owned",
      text: n("老何当面认了，那晚是自己的船撞断了桥栏。", "Boatman He admitted face to face that the ferry broke the railing that night."),
      source: { kind: "heard", who: { ...n("船夫老何", "Boatman He"), id: "old_he" }, how: "saw" },
      at: null,
      marks: [],
      chain: [n("船夫老何", "Boatman He")],
      case_role: "admission",
    };
    const key = (over: Record<string, unknown> = {}) => {
      const card = stmt.readyKey(over);
      const [cause, ...rest] = card.parts as Array<{ options: Array<Record<string, unknown>> }>;
      const boat = { ...cause!.options[0], id: "boat", support: 2, entries: ["n_boat", "n_owned"] };
      return { ...card, parts: [{ ...cause, chosen: "boat", options: [boat, ...cause!.options.slice(1)] }, ...rest] };
    };
    await fake.openFirstDay(lantern, { notebook: [...fake.notebook(), owned], statement: key() });
    await fake.recordSent(page);
    await page.getByTestId("btn-notebook").click();
    await page.getByTestId("workspace-tab-statement").click();
    await page.getByTestId("statement-state").click();
    await page.getByTestId("statement-confirm").click();
    const id = String((await fake.sentSoFar(page)).at(-1)?.action_id);
    const told = key({ can_state: false, why_not: stmt.WHY_USED, used_today: true, last: stmt.LAST_TOLD });
    await fake.feedFrame(page, { statement: told }, [{ kind: "action_ack", tick: 8, action_id: id, result: "applied", reason: null }, stmt.spokeEvent(stmt.LAST_TOLD)]);
    const line = page.getByTestId("hearing-cause");
    await line.locator("summary").click();
    await expect(line.getByTestId("hearing-admitted")).toHaveText("ManagerBoatman He admitted face to face that the ferry broke the railing that night.");
    await expect(line.getByTestId("hearing-witness")).toHaveCount(0);
    await expect(line).not.toContainText(en["hearing.infer.boat"]);
    await line.getByTestId("hearing-open").click();
    await expect(page.locator('[data-testid="note"][data-id="n_owned"]')).toBeInViewport();
  });
});

const QUARREL = { id: "quarrel", kind: "matter", label: n("两家的旧怨", "the old quarrel between the families") };

/** The name of a person as the page says it. */
const nameOf = (page: Page, id: string): Promise<string> => page.evaluate((who) => window.__lantern.play.nameOf(who).en, id);

/** The card of the matter between the families, as the core sends it: ask Granny Li first. */
const OLD_CARD = {
  id: "t_old_account",
  kind: "lead",
  job: "peace",
  text: n("两家的疙瘩从哪来", "What came between the families"),
  why: null,
  next: n("问问李老太，两家是怎么结下疙瘩的。", "Ask Granny Li what came between the two families."),
  state: "open",
  blocker: null,
  action: { verb: "ask", npc: "li_laotai", item: "quarrel" },
  window: null,
};

test.describe("the matter between the two families", () => {
  test("is asked about in a group of its own after the things, and its answer is an answer like any other", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.startTalk(page, "li_laotai");
    const player = await fake.playerOf(page);
    const topics = player.topics as unknown[];
    await fake.feedFrame(page, { player: { ...player, topics: [...topics.slice(0, 2), QUARREL, ...topics.slice(2), { id: "p_bridge", kind: "place", label: n("石桥", "Stone Bridge") }] } });
    await page.getByTestId("verb-ask").click();
    await page.getByTestId("ask-more").click();
    const groups = page.getByTestId("topic-chips").locator(".chip-group");
    expect(await groups.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.kind))).toEqual(["matter", "place"]);
    await expect(groups.first().locator(".chip-group-label")).toHaveText("Old matters");
    await page.locator('[data-testid="topic-chip"][data-id="quarrel"]').click();
    const sent = (await fake.sentSoFar(page)).at(-1)!;
    expect(sent).toMatchObject({ type: "ask", topic: "quarrel" });
    const reply = { npc: "li_laotai", until: 99_999, text: n("周家？先把老二的事问清楚，别的回头再讲。", "The Zhous? Get to the bottom of this business with my son first.") };
    await fake.feedFrame(page, { bubbles: [reply] }, [
      { kind: "action_ack", tick: 2, action_id: sent.action_id, result: "applied", reason: null },
      { kind: "asked", tick: 2, npc: "li_laotai", topic: "quarrel", answer: "about", path: "", prop: null, source: null, entry: null, new: false },
    ]);
    await expect(page.getByTestId("talk-line").last()).toContainText("The Zhous?");
    await expect(page.getByTestId("game-note")).toHaveCount(0);
  });

  test("comes first in the list that the button of its card opens", async ({ lantern }) => {
    const page = lantern.page;
    const tasks = fake.tasks() as { tracked: string; tasks: unknown[] };
    await fake.openFirstDay(lantern, { ...tasks, tasks: [...tasks.tasks, OLD_CARD] });
    await fake.startTalk(page, "li_laotai");
    const player = await fake.playerOf(page);
    await fake.feedFrame(page, { player: { ...player, topics: [...(player.topics as unknown[]), QUARREL] } });
    await page.locator('[data-testid="person-task"][data-id="t_old_account"]').click();
    await expect(page.getByTestId("topic-chips")).toBeVisible();
    await expect(page.getByTestId("ask-top").getByTestId("topic-chip").first()).toHaveAttribute("data-id", "quarrel");
  });

  test("has a card whose buttons do what they say, at each of its steps", async ({ lantern }) => {
    const page = lantern.page;
    const step = (action: Record<string, unknown>) => ({ tracked: "t_old_account", tasks: [{ ...OLD_CARD, action }] });
    await fake.openFirstDay(lantern, step({ verb: "move", place: "p_teahouse" }));
    await fake.recordSent(page);
    const button = page.getByTestId("task-do");
    await expect(button).toHaveText("Go to Teahouse");
    await button.click();
    expect((await fake.sentSoFar(page)).at(-1)).toMatchObject({ type: "move", place: "p_teahouse" });

    // In a talk the slip is folded, and the button of the card stands on the sheet of the talk.
    const inTalk = page.locator('[data-testid="person-task"][data-id="t_old_account"]');
    for (const [npc, label, verb] of [["zhangfang", "Ask ", "ask"], ["zuzhang", "Ask ", "ask"], ["zuzhang", "Tell ", "tell"]] as const) {
      await fake.startTalk(page, npc);
      const player = await fake.playerOf(page);
      await fake.feedFrame(page, { ...step({ verb, npc, item: verb === "tell" ? "pr_account_town" : "quarrel" }), player: { ...player, topics: [...(player.topics as unknown[]), QUARREL] } });
      await expect(inTalk).toHaveText(`${label}${await nameOf(page, npc)}`);
      await inTalk.click();
      if (verb === "tell") await expect(page.getByTestId("picker-tell")).toBeVisible();
      else await expect(page.getByTestId("ask-top").getByTestId("topic-chip").first()).toHaveAttribute("data-id", "quarrel");
      await page.getByTestId("verb-leave").click();
      await fake.feedFrame(page, { player: { ...player, talk: null } }, [{ kind: "talk_end", tick: 3, npc, reason: "left" }]);
    }
    expect(lantern.pageErrors).toEqual([]);
  });
});

const BOOK_LINES = [
  { npc: "zuzhang", ...n("上回修桥，李家出竹六十根。族簿漏记，今日补上。", "When the bridge was last mended, the Li family gave sixty poles of bamboo. The book left it out. It is written in today.") },
  { npc: "li_laotai", ...n("……老头子要是能听见这一句，该多好。", "...I wish my husband had lived to hear that.") },
  { npc: "zhou_zhanggui", ...n("早该补了。当年是周某看见了没言语。", "It should have been done long ago. I saw it was missing, and I said nothing.") },
];
const TABLE_LINES = [
  { npc: "li_laotai", ...n("这顿饭我吃。", "I will eat this meal.") },
  { npc: "zhou_zhanggui", ...n("往后两家走动走动。", "Let the two houses call on each other again.") },
];

const advance = (page: Page, ms: number): Promise<void> => page.evaluate((more) => window.__lantern.showClock!.advance(more), ms);
const holds = (page: Page): Promise<string[]> => page.evaluate(() => [...(window.__lantern.client.state.stats?.reasons ?? [])]);

test.describe("what people say aloud", () => {
  test.use({ map: true });

  const SHOWN = `${fake.TOWN}&director=on&showclock=manual`;

  async function town(lantern: Parameters<typeof fake.openFirstDay>[0], query: string): Promise<void> {
    await fake.openFirstDay(lantern, { notebook: [], commitments: [], moments: [], moment_hold: [] }, query);
    await lantern.page.waitForFunction(() => window.__lantern.play.director.port !== null);
    await expect.poll(() => lantern.page.evaluate(() => window.__lantern.view.stats().people)).toBe(20);
  }

  test("the clan book put right: the slip folds and the note of a person goes, then the title and its three lines over the map one by one, and a button that ends them", async ({ lantern }) => {
    const page = lantern.page;
    await town(lantern, SHOWN);
    await page.evaluate(() => window.__lantern.play.onFocus?.("li_da"));
    await openTheNote(page);
    await expect(page.getByTestId("person-card")).toBeVisible();
    await fake.feedFrame(page, {}, [{ kind: "book_mended", tick: 2, venue: "p_teahouse", seen: true, named: 9, lines: BOOK_LINES }]);
    const show = page.getByTestId("director");
    await expect(show).toHaveAttribute("data-show", "book_mended");
    await expect(page.getByTestId("topbar-task")).toHaveAttribute("data-open", "false");
    await expect(page.getByTestId("person-card")).toHaveCount(0);
    await expect.poll(() => holds(page)).toContain("show");
    const caption = page.getByTestId("director-caption");
    await expect(caption).toHaveText("The clan book is put right");
    await expect(caption).toHaveAttribute("data-style", "title");
    await expect(page.getByTestId("director-skip")).toBeVisible();
    // Each line is read at its own pace, from the first of them after the title.
    await advance(page, 3200);
    await expect(caption).toHaveText(`${await nameOf(page, "zuzhang")}: “${BOOK_LINES[0]!.en}”`);
    await advance(page, 9500);
    await expect(caption).toHaveText(`${await nameOf(page, "li_laotai")}: “${BOOK_LINES[1]!.en}”`);
    await page.getByTestId("director-skip").click();
    await expect(show).toHaveCount(0);
    await expect.poll(() => holds(page)).not.toContain("show");
    await expect(page.getByTestId("game-note")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a manager who was not at the teahouse has the title in a note, and nothing is played", async ({ lantern }) => {
    const page = lantern.page;
    await town(lantern, SHOWN);
    await fake.feedFrame(page, {}, [{ kind: "book_mended", tick: 2, venue: "p_teahouse", seen: false, named: 9, lines: BOOK_LINES }]);
    await expect(page.getByTestId("game-note")).toHaveText("The clan book is put right");
    await expect(page.getByTestId("director")).toHaveCount(0);
  });

  test("the meal: the two lines over the map before the card that says the families are at peace", async ({ lantern }) => {
    const page = lantern.page;
    await town(lantern, `${fake.GUIDED}&director=on&showclock=manual`);
    await fake.primeHelp(page);
    await fake.feedFrame(page, {}, [
      { kind: "flag", tick: 2, flag: "reconciled" },
      { kind: "feast", tick: 2, venue: "p_teahouse", named: 8, lines: TABLE_LINES },
    ]);
    await expect(page.getByTestId("director")).toHaveAttribute("data-show", "feast");
    await expect(page.getByTestId("director-caption")).toHaveText(`${await nameOf(page, "li_laotai")}: “${TABLE_LINES[0]!.en}”`);
    await expect(page.getByTestId("show-card")).toHaveCount(0);
    await advance(page, 5000);
    await expect(page.getByTestId("director-caption")).toHaveText(`${await nameOf(page, "zhou_zhanggui")}: “${TABLE_LINES[1]!.en}”`);
    await expect(page.getByTestId("show-card")).toHaveCount(0);
    await advance(page, 6000);
    await expect(page.getByTestId("director")).toHaveCount(0);
    await expect(page.getByTestId("show-card")).toHaveAttribute("data-job", "peace");
    expect(lantern.pageErrors).toEqual([]);
  });
});

/** Those somebody waits for, and those who wait, as the core names them. */
const FRIENDS = ["zhou_erlang", "li_da"];

/** The names of people that stand as buttons in an element, by their ids. */
const pointersIn = (page: Page, testid: string): Promise<string[]> =>
  page.getByTestId(testid).getByTestId("pointer").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.npc ?? ""));

const approaching = (page: Page): Promise<string | null> => page.evaluate(() => window.__lantern.play.state.approach?.npc ?? null);

test.describe("a yes that waits", () => {
  test("names the friends to be asked as buttons, which mark them while the talk lasts", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.answerPreview(page, fake.PREVIEW);
    await fake.startTalk(page, "li_laotai");
    await page.getByTestId("verb-entrust").click();
    await page.getByTestId("request-confirm").click();
    const id = (await fake.sentSoFar(page)).at(-1)!.action_id;
    await fake.feedFrame(page, {}, [
      { kind: "entrusted", tick: 2, npc: "li_laotai", request: "join", detail: "", result: "agreed", pending: false, joined: false, called: true, waits: 2, friends: FRIENDS },
      { kind: "action_ack", tick: 2, action_id: id, result: "applied", reason: null },
    ]);
    const result = page.getByTestId("request-result");
    await expect(result).toHaveAttribute("data-waits", "true");
    await expect(result).toContainText(`You could ask ${await nameOf(page, "zhou_erlang")} or ${await nameOf(page, "li_da")} first.`);
    expect(await pointersIn(page, "request-result")).toEqual(FRIENDS);
    await result.locator('[data-testid="pointer"][data-npc="zhou_erlang"]').click();
    // The talk goes on: the manager does not walk off, and the friend is kept as a lead and brought into view.
    await expect(page.getByTestId("lead")).toHaveAttribute("data-npc", "zhou_erlang");
    await expect(page.locator('[data-testid="person-card"][data-person="zhou_erlang"]')).toBeVisible();
    expect(await approaching(page)).toBeNull();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("names those who wait under the row of the helpers, as buttons that walk up to them", async ({ lantern }) => {
    const page = lantern.page;
    const willing = FRIENDS.map((npc) => ({ npc, waits: 1 }));
    await fake.openFirstDay(lantern, { board: fake.boardKey({ willing, called: true }) });
    await fake.recordSent(page);
    await page.getByTestId("board-toggle").click();
    const line = page.getByTestId("board-willing");
    await expect(line).toHaveText(`${await nameOf(page, "zhou_erlang")}, ${await nameOf(page, "li_da")} said yes, but will not come until more people they know do.`);
    expect(await pointersIn(page, "board-willing")).toEqual(FRIENDS);
    await line.locator('[data-testid="pointer"][data-npc="li_da"]').click();
    await expect.poll(() => approaching(page)).toBe("li_da");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("brings the one named on the board into view while a talk lasts, without walking off", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern, { board: fake.boardKey({ willing: [{ npc: "li_da", waits: 0 }], called: false }) });
    await fake.recordSent(page);
    await fake.startTalk(page, "li_laotai");
    await page.getByTestId("board-toggle").click();
    const before = (await fake.sentSoFar(page)).length;
    await page.getByTestId("board-willing").getByTestId("pointer").click();
    await expect(page.locator(".shell")).toHaveAttribute("data-ledger", "");
    await expect(page.locator('[data-testid="person-card"][data-person="li_da"]')).toBeVisible();
    expect(await approaching(page)).toBeNull();
    expect((await fake.sentSoFar(page)).slice(before).filter((action) => action.type === "move" || action.type === "talk")).toEqual([]);
    expect(lantern.pageErrors).toEqual([]);
  });
});

/** A night of the first day with the help on, the card up and the world held for it. The one task that is followed waits, or has its step to take. */
async function nightfall(lantern: Parameters<typeof fake.openFirstDay>[0], action: Record<string, unknown> | null): Promise<void> {
  const task = { id: "t_bamboo_first", kind: "obstacle", job: "bridge", text: n("借到李家的第一批竹子", "Get the first load of bamboo from the Li family"), why: null, next: null, state: "open", blocker: null, action, window: { day: 2, from: 6, to: 9, place: "p_bridge" } };
  await fake.openFirstDay(lantern, { tracked: "t_bamboo_first", tasks: [task], board: fake.boardKey(), notebook: [], commitments: [] }, fake.GUIDED);
  await fake.primeHelp(lantern.page);
  await fake.feedFrame(lantern.page, { ...fake.night(), time: { day: 1, hour: 21, minute: 0, phase: "night" } });
  await expect(lantern.page.getByTestId("night")).toBeVisible();
}

test.describe("the summary of the night", () => {
  test("has a button to rest until morning where the fast-forward is offered, which puts the card away and runs the day on", async ({ lantern }) => {
    const page = lantern.page;
    await nightfall(lantern, null);
    // A host that was running the world says that the page's hold for the card is what stands. It is said once and not overtaken, and what the page asks
    // of the host from here on is written down and not passed on, so that the hold stands until the host would say otherwise.
    await page.evaluate(() => {
      const client = window.__lantern.client;
      const host = client as unknown as { onMessage(message: { type: string }): void };
      const deliver = host.onMessage.bind(client);
      host.onMessage = (message) => {
        if (message.type !== "stats") deliver(message);
      };
      deliver({ type: "stats", stats: { ...client.state.stats, reasons: ["page"] } } as { type: string });
      const asked: unknown[][] = [];
      (window as unknown as { __host: unknown[][] }).__host = asked;
      client.setPace = (speed: number, skip = false) => void asked.push(["pace", speed, skip]);
      client.resume = (reason = "user") => void asked.push(["resume", reason]);
    });
    await expect.poll(() => holds(page)).toEqual(["page"]);
    const rest = page.getByTestId("night-rest");
    await expect(rest).toHaveText("Rest until morning");
    await expect(page.getByTestId("night-done")).toHaveText("Got it");
    await rest.click();
    await expect(page.getByTestId("night")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __host: unknown[][] }).__host)).toContainEqual(["pace", 12, true]);
    expect(await page.evaluate(() => window.__lantern.play.skip.running)).toBe(true);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("has no such button where something is to be done now", async ({ lantern }) => {
    const page = lantern.page;
    await nightfall(lantern, { verb: "talk", npc: "li_laotai" });
    await expect(page.getByTestId("night-done")).toBeVisible();
    await expect(page.getByTestId("night-rest")).toHaveCount(0);
  });
});

/** What can be said in public where the manager stands: all the evidence, one piece of it, and the meal of the two families. */
const SPEAK = [
  { id: "all", label: n("把手里的凭据都拿出来", "Show everything you hold"), body: { kind: "evidence" } },
  { id: "item:cd_liner", label: n("拿出「灯笼衬纸」", "Show: the lantern liner"), body: { kind: "evidence", evidence: ["cd_liner"] } },
  { id: "meal", label: n("摆一桌和解饭", "Host a reconciliation meal"), body: { kind: "meal" } },
];

/** The first day where the manager may call for helpers and speak in public, with one task whose button does `action`. */
async function inPublic(lantern: Parameters<typeof fake.openFirstDay>[0], action: Record<string, unknown>): Promise<void> {
  const task = { id: "t_act", kind: "need", job: "bridge", text: n("找帮手", "Find helpers"), why: null, next: null, state: "open", blocker: null, action, window: null };
  await fake.openFirstDay(lantern, { tracked: "t_act", tasks: [task], hud: { verbs: ["move", "listen", "look", "rally", "speak", "speak_publicly"], verbs_off: {} } });
  const player = await fake.playerOf(lantern.page);
  await fake.feedFrame(lantern.page, { player: { ...player, offers: { ...(player.offers as Record<string, unknown>), speak: SPEAK } } });
  await fake.recordSent(lantern.page);
}

test.describe("the acts that warn before they are done", () => {
  test("calls for helpers only once the player has said yes, from the strip and from the slip", async ({ lantern }) => {
    const page = lantern.page;
    await inPublic(lantern, { verb: "rally" });
    const card = page.getByTestId("act-confirm");
    for (const start of ["verb-rally", "task-do"]) {
      await page.getByTestId(start).click();
      await expect(card).toHaveAttribute("data-act", "rally");
      await expect(card).toContainText(en["confirm.rally"]);
      await card.getByTestId("request-cancel").click();
      await expect(card).toHaveCount(0);
    }
    expect(await fake.sentSoFar(page)).toEqual([]);
    await page.getByTestId("task-do").click();
    await card.getByTestId("request-confirm").click();
    await expect(card).toHaveCount(0);
    expect((await fake.sentSoFar(page)).map((action) => action.type)).toEqual(["rally"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("lays everything out only once the player has said yes, and a single piece as before", async ({ lantern }) => {
    const page = lantern.page;
    await inPublic(lantern, { verb: "speak", kind: "evidence" });
    const card = page.getByTestId("act-confirm");
    const option = (id: string) => page.getByTestId("picker-speak").locator(`[data-testid="picker-option"][data-id="${id}"]`);
    for (const start of ["verb-speak", "task-do"]) {
      await page.getByTestId(start).click();
      await option("all").click();
      await expect(card).toHaveAttribute("data-act", "show");
      await expect(card).toContainText("Show everything you hold");
      await expect(card).toContainText(en["confirm.show"]);
      await expect(page.getByTestId("picker-speak")).toHaveCount(0);
      await card.getByTestId("request-cancel").click();
      await expect(card).toHaveCount(0);
    }
    expect(await fake.sentSoFar(page)).toEqual([]);
    await page.getByTestId("verb-speak").click();
    await option("all").click();
    await card.getByTestId("request-confirm").click();
    await page.getByTestId("verb-speak").click();
    await option("item:cd_liner").click();
    await expect(card).toHaveCount(0);
    expect((await fake.sentSoFar(page)).map((action) => [action.type, action.kind, action.evidence])).toEqual([["speak", "evidence", undefined], ["speak", "evidence", ["cd_liner"]]]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("opens the confirm of the meal itself from the button of the slip, and not the list", async ({ lantern }) => {
    const page = lantern.page;
    await inPublic(lantern, { verb: "speak", kind: "meal" });
    await page.getByTestId("task-do").click();
    const card = page.getByTestId("act-confirm");
    await expect(card).toHaveAttribute("data-act", "meal");
    await expect(card).toContainText("Host a reconciliation meal");
    await expect(page.getByTestId("picker-speak")).toHaveCount(0);
    await card.getByTestId("request-confirm").click();
    expect((await fake.sentSoFar(page)).map((action) => [action.type, action.kind])).toEqual([["speak", "meal"]]);
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the numbers of the board", () => {
  test("say what they are, each on a line under the number", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern, { board: fake.boardKey() });
    await page.getByTestId("board-toggle").click();
    for (const [stat, of] of [["promised", "promised"], ["turnout", "turnout"], ["reputation", "reputation"]] as const) {
      const note = page.getByTestId(`stat-${stat}`).getByTestId(`note-${of}`);
      await expect(note).toHaveText(en[`board.note.${of}`]);
      const value = await page.getByTestId(`stat-${stat}`).locator(".stat-value").boundingBox();
      expect((await note.boundingBox())!.y).toBeGreaterThanOrEqual(value!.y + value!.height - 1);
    }
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the ending page", () => {
  test("heads the number of the people the words reached and the list of their names with the same words", async ({ lantern }) => {
    const page = lantern.page;
    const full = CASES[0]!;
    const spoke = { tellings: 4, lies: 1, ways: { faithful: 3, fabricate: 1 }, told: [], reached: ["li_er", "old_he", "zhou_zhanggui"], retold: 2, furthest: 3, caught: [] };
    const ending = { ...endingOf(full), reveal: { ...REVEAL, player: { spoke, texts: {} } } };
    for (const [lang, words] of [["en", en["ending.reached"]], ["zh", zh["ending.reached"]]] as const) {
      await fake.openFirstDay(lantern, nightFrame(full), fake.TOWN);
      await lantern.setLang(lang);
      await fake.feedFrame(page, nightFrame(full, { ending }), [ending]);
      const card = page.getByTestId("reveal-spoke");
      await expect(card.locator("div:has(> [data-testid='spoke-reached']) > dt")).toHaveText(words);
      await expect(card.getByTestId("spoke-reached-names").locator("h4")).toHaveText(words);
    }
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the phrase that turns a page", () => {
  test("is placed by what is shown, not by the lines that a closed fold holds", async ({ lantern }) => {
    const many = [0, 1, 2, 3].flatMap((k) => fake.notebook().map((entry) => ({ ...entry, id: `${String(entry.id)}_${k}` })));
    await fake.openFirstDay(lantern, { notebook: many });
    const page = lantern.page;
    await page.setViewportSize(MIN_WINDOW);
    await page.getByTestId("btn-notebook").click();
    await expect(page.getByTestId("notebook")).toHaveAttribute("data-open", "true");
    const leaf = page.getByTestId("notes-leaf");
    await expect(page.getByTestId("notes-turn")).toBeVisible();
    await expect(leaf.getByTestId("chain").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    // The height that the phrase is given, at every eighth pixel of the page.
    const heights = () => leaf.evaluate(async (el) => {
      const settled = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      const found: string[] = [];
      for (let top = 0; top < el.scrollHeight - el.clientHeight - 8; top += 8) {
        el.scrollTop = top;
        await settled();
        found.push(`${top}: ${el.style.getPropertyValue("--turn-h")}`);
      }
      return found;
    });
    const folded = await heights();
    expect(folded.length).toBeGreaterThan(20);
    // With what the closed folds hold taken out of the page altogether, the phrase is where it was.
    await leaf.evaluate((el) => el.querySelectorAll("details:not([open]) > :not(summary)").forEach((node) => node.remove()));
    expect(await heights()).toEqual(folded);
    expect(lantern.pageErrors).toEqual([]);
  });
});

/** The story of the lost lantern as far as the questions of the fourth day, with every record written down, so that the notebook is as long as it gets. */
const QUESTIONS = ["wood", "bamboo", "delivery", "light", "examine", "closing", "lock", "gong", "dawn", "inspect", "cloth", "ask", "horse", "ask",
  "tassel", "ask", "quote-tassel", "visit", "granny", "carpenter", "both", "clear", "promise", "tea", "watch", "store"];

test.describe("the confrontation of the lost lantern", () => {
  test("gives a line that the phrase covers no hover, and the phrase still turns the page", async ({ lantern }) => {
    const page = lantern.page;
    await page.goto(`${lantern.servers.app.origin}/?pace=60`);
    await lantern.waitReady();
    await expect(page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
    await page.setViewportSize(MIN_WINDOW);
    await page.evaluate((moves) => localStorage.setItem("lantern.lost-five-2", JSON.stringify({ version: 2, route: "clerk", moves })), QUESTIONS);
    await page.getByTestId("opening").getByTestId("lang-en").click();
    await page.getByTestId("opening-lost").click();
    const panel = page.getByTestId("five-days");
    await expect(panel).toHaveAttribute("data-stage", "confront");
    await expect(page.getByTestId("days-turn")).toBeVisible();
    // A record of the notebook that the phrase lies over, and a place on it that is away from the phrase's own words.
    const covered = await panel.evaluate((el) => {
      const bar = el.querySelector(".turn-bar")!.getBoundingClientRect();
      for (const record of Array.from(el.querySelectorAll('[data-testid^="days-press-"]'))) {
        const box = record.getBoundingClientRect();
        const top = Math.max(box.top, bar.top), bottom = Math.min(box.bottom, bar.bottom, el.getBoundingClientRect().bottom);
        if (bottom - top > 4) return { id: record.getAttribute("data-testid")!, x: box.left + 20, y: (top + bottom) / 2 };
      }
      return null;
    });
    expect(covered, "a record lies under the phrase").not.toBeNull();
    await page.mouse.move(covered!.x, covered!.y);
    const record = page.getByTestId(covered!.id);
    expect(await record.evaluate((el) => el.matches(":hover"))).toBe(false);
    expect(await record.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("dashed");
    await page.getByTestId("days-turn").getByRole("button").click();
    await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});
