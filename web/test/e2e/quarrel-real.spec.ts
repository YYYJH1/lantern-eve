import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, type LanternPage, test } from "../support/fixtures.ts";
import { asPlayer, frameOf, letGo, loadMoment, recordFollower } from "../support/follower.ts";
import { closeCards, leaveTalk, openTopic, talkingTo, untilSettled, waitForClock } from "../support/real.ts";
import { steady } from "../support/steady.ts";

// The old quarrel of the two families on the real core, by the button of its own card and nothing else: the follower's game is loaded on its
// fourth morning, the card is followed, and each step is a press of the button it has at that moment (ask Granny Li, ask the accountant, tell the
// elder, go to the teahouse) and the one press in the talk it leads to. In the evening the elder writes the line in, the page plays the three lines
// over the map, the notebook has the note, and the page of the peace has the deed done. A second game goes the same way and on to what the page
// shows afterwards. Pictures are taken when LANTERN_SHOTS_DIR names a folder.
test.use({ map: true, locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 720 } });

const SHOTS = process.env.LANTERN_SHOTS_DIR ?? "";
const CARD = "t_old_account";
const TOPIC = "quarrel";

interface World {
  notebook: Array<{ id: string; text: { zh: string; en: string } }>;
  board: { peace: { grudge: number | null; acts: Array<{ id: string; done: boolean }> } };
  tasks: Array<{ id: string; state: string }>;
}

const worldOf = (page: Page): Promise<World> => page.evaluate(() => window.__lantern.client.state.frame as unknown as World);
const noteWith = async (page: Page, words: string): Promise<string | null> => (await worldOf(page)).notebook.find((note) => note.text.zh.includes(words))?.id ?? null;
const mended = (world: World): boolean => world.board.peace.acts.find((act) => act.id === "mend_book")?.done === true;

let shots = 0;
async function snap(page: Page, name: string): Promise<void> {
  if (SHOTS === "") return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await steady(page);
  await page.screenshot({ path: path.join(SHOTS, `quarrel-${String(++shots).padStart(2, "0")}-${name}-zh-light-1280x720.png`) });
}

/** The card is followed and says what comes next in these words. */
async function cardSays(page: Page, next: string): Promise<void> {
  await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", CARD);
  await expect(page.getByTestId("task-next")).toHaveText(next);
}

/** Presses the button of the card and waits until the talk it leads to is on. A person who was busy or had moved on is gone to again. */
async function follow(page: Page, verb: string, npc: string): Promise<void> {
  const button = page.getByTestId("task-do");
  await expect(button).toHaveAttribute("data-verb", verb);
  let last = 0;
  await expect
    .poll(
      async () => {
        await closeCards(page);
        if (await talkingTo(page, npc)) return true;
        const idle = await page.evaluate(() => window.__lantern.play.state.approach === null && window.__lantern.play.state.talk === null);
        if (idle && Date.now() - last > 1500) {
          last = Date.now();
          await button.click({ timeout: 5000 }).catch(() => undefined);
        }
        return false;
      },
      { timeout: 120_000, intervals: [200] },
    )
    .toBe(true);
}

/** Asks about the matter, which leads the list of questions that the button of the card has opened. */
async function askTheMatter(page: Page): Promise<void> {
  await expect.poll(() => openTopic(page, TOPIC), { timeout: 30_000 }).toBe(true);
  await expect(page.getByTestId("topic-chip").first()).toHaveAttribute("data-id", TOPIC);
  await page.locator(`[data-testid="topic-chip"][data-id="${TOPIC}"]`).click();
  await untilSettled(page);
}

test("the old quarrel is found out and the clan book put right, step by step from the button of its card", async ({ lantern }) => {
  test.setTimeout(900_000);
  const page = lantern.page;
  await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "fourth morning", recordFollower(4, 8, 0));
  await asPlayer(page);
  // The moments of the map, the scene of the book among them, are not shown on a page made for a test until they are turned on.
  await page.evaluate(() => {
    window.__lantern.play.director.enabled = true;
  });
  const before = await worldOf(page);
  expect(mended(before)).toBe(false);
  await letGo(page);

  await page.getByTestId("task-more").locator("summary").click();
  await page.locator(`[data-testid="task-other"][data-id="${CARD}"]`).getByTestId("task-track").click();
  await cardSays(page, "问问李老太，她跟周家是怎么结下疙瘩的。");
  await snap(page, "card");

  await follow(page, "ask", "li_laotai");
  await askTheMatter(page);
  await expect.poll(() => noteWith(page, "李家也出了竹子")).not.toBeNull();
  await snap(page, "granny");
  await leaveTalk(page);

  await cardSays(page, "去集市找账房，查上回修桥的公账。");
  await follow(page, "ask", "zhangfang");
  await askTheMatter(page);
  await expect.poll(() => noteWith(page, "公账上两家都有")).not.toBeNull();
  await snap(page, "accountant");
  await leaveTalk(page);

  await cardSays(page, "把公账上的记录讲给族长听。");
  const entry = (await noteWith(page, "公账上两家都有"))!;
  await follow(page, "tell", "zuzhang");
  if ((await page.getByTestId("picker-tell").count()) === 0) await page.getByTestId("verb-tell").click();
  await page.locator(`[data-testid="picker-tell"] [data-testid="picker-option"][data-id="${entry}"]`).click();
  await untilSettled(page);
  await expect(page.getByTestId("talk-area")).toContainText("傍晚到茶馆，老夫当着大家的面补上这一笔。");
  await snap(page, "elder");
  await leaveTalk(page);

  // The card waits for the evening, and has the way to the teahouse on its button from half past four.
  await cardSays(page, "傍晚去茶馆，看族长补族簿。");
  await expect(page.getByTestId("task-window")).toContainText("茶馆");
  await expect(page.getByTestId("task-do")).toHaveCount(0);
  await waitForClock(page, 16, 32, 4);
  await expect(page.getByTestId("task-do")).toHaveAttribute("data-verb", "move");
  await page.getByTestId("task-do").click();

  const director = page.getByTestId("director");
  await expect
    .poll(
      async () => {
        if ((await director.count()) === 0) await closeCards(page);
        return page.evaluate(() => document.querySelector('[data-testid="director"]')?.getAttribute("data-show") ?? null);
      },
      { timeout: 240_000, intervals: [100] },
    )
    .toBe("book_mended");
  const caption = page.getByTestId("director-caption");
  await expect(caption).toHaveText("族簿补上了");
  await snap(page, "book-title");
  for (const [who, words] of [
    ["族长", "上回修桥，李家出竹六十根。族簿漏记，今日补上。"],
    ["李老太", "……老头子要是能听见这一句，该多好。"],
    ["周掌柜", "早该补了。当年是周某看见了没言语。"],
  ] as const) {
    await expect(caption).toContainText(words, { timeout: 30_000 });
    await expect(caption).toContainText(who);
    await snap(page, `book-${who}`);
  }
  await expect(director).toHaveCount(0, { timeout: 30_000 });

  await expect.poll(() => noteWith(page, "族长在茶馆当众补了族簿")).not.toBeNull();
  const after = await worldOf(page);
  expect(mended(after)).toBe(true);
  expect(after.board.peace.grudge ?? 100).toBeLessThan(before.board.peace.grudge ?? 0);
  expect(after.tasks.find((task) => task.id === CARD)?.state).toBe("done");
  expect((await frameOf(page)).time.day).toBe(4);
  expect(lantern.pageErrors).toEqual([]);
});

/** The same way by the buttons of the card, from the fourth morning to the end of the lines at the teahouse. */
async function toTheBook(lantern: LanternPage): Promise<void> {
  const page = lantern.page;
  await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "fourth morning", recordFollower(4, 8, 0));
  await asPlayer(page);
  await page.evaluate(() => {
    window.__lantern.play.director.enabled = true;
  });
  await letGo(page);
  await page.getByTestId("task-more").locator("summary").click();
  await page.locator(`[data-testid="task-other"][data-id="${CARD}"]`).getByTestId("task-track").click();
  for (const [npc, words] of [["li_laotai", "李家也出了竹子"], ["zhangfang", "公账上两家都有"]] as const) {
    await follow(page, "ask", npc);
    await askTheMatter(page);
    await expect.poll(() => noteWith(page, words)).not.toBeNull();
    await leaveTalk(page);
  }
  const entry = (await noteWith(page, "公账上两家都有"))!;
  await follow(page, "tell", "zuzhang");
  if ((await page.getByTestId("picker-tell").count()) === 0) await page.getByTestId("verb-tell").click();
  await page.locator(`[data-testid="picker-tell"] [data-testid="picker-option"][data-id="${entry}"]`).click();
  await untilSettled(page);
  await leaveTalk(page);
  await waitForClock(page, 16, 32, 4);
  await page.getByTestId("task-do").click();
  await expect(page.getByTestId("director")).toHaveAttribute("data-show", "book_mended", { timeout: 240_000 });
  await expect(page.getByTestId("director")).toHaveCount(0, { timeout: 60_000 });
}

test("the page of the peace has the fourth act done, and the paper of the next morning tells that the book was put right", async ({ lantern }) => {
  test.setTimeout(900_000);
  const page = lantern.page;
  await toTheBook(lantern);
  await page.getByTestId("board-toggle").click();
  await page.getByTestId("board-tab-peace").click();
  await expect(page.getByTestId("peace-act").filter({ hasText: "族簿漏掉的那一笔" })).toHaveAttribute("data-done", "true");
  await snap(page, "peace");
  await page.getByTestId("board-tab-peace").click();
  await waitForClock(page, 20, 30, 4, 240_000);
  await expect(page.getByTestId("night")).toBeVisible({ timeout: 120_000 });
  await snap(page, "night");
  await page.getByTestId("night-done").click();
  await expect(page.getByTestId("gazette")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId("gazette")).toContainText("族簿补记一条");
  await snap(page, "paper");
  expect(lantern.pageErrors).toEqual([]);
});
