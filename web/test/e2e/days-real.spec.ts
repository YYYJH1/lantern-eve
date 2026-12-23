import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import { asPlayer, frameOf, letGo, loadMoment, recordFollower, type Seen } from "../support/follower.ts";
import { leaveTalk, openRequest } from "../support/real.ts";
import { steady } from "../support/steady.ts";

// The days after the first, on frames of the real core. The page of the game the opening page starts loads a recording of the follower
// (tools/bots/follower.py), a manager who does only what the top bar says, made by the core under CPython and put into the browser as a save:
// the core in the browser (Pyodide) plays it again tick by tick and checks every hash on the way, and the page shows what it makes of the real
// frames at that moment. Nothing is fed to the page by hand: the top bar, the task card and the preparation board are read off the page and
// compared with the frame the page was given. The paper of the morning and the summary of the night are the cards that the real core makes at
// seven and at dusk: the recording is made a few minutes before, the world is let go, and the card that comes is read against what the page
// kept from the frame that had it. The pictures are taken when LANTERN_SHOTS_DIR names a folder.
test.use({ map: true });

const SHOTS = process.env.LANTERN_SHOTS_DIR ?? "";

/** What the page kept of the paper of the morning and of the summary of the night, from the frame of the call that made them. */
interface Kept {
  gazette: { day: number; head: { kind: string; text: { zh: string; en: string } }; news: Array<{ kind: string; text: { zh: string; en: string } }>; today: { id: string; text: { zh: string; en: string }; window: { day: number } | null } | null; more: Array<{ id: string }>; talk: Array<{ kind: string }> } | null;
  night: { day: number; changed: { kind: string; text: { zh: string; en: string } }; blocked: { id: string } | null; step: { id: string; window: { day: number } | null } | null } | null;
}

const keptOf = (page: Page): Promise<Kept> =>
  page.evaluate(() => {
    const flows = window.__lantern.play.flows.state;
    return { gazette: (flows.recap?.gazette ?? null) as unknown as Kept["gazette"], night: (flows.night?.night ?? null) as unknown as Kept["night"] };
  });

const holdOn = (page: Page): Promise<boolean> => page.evaluate(() => window.__lantern.play.hold.active);

let shots = 0;
const picture = (name: string, tag: string, more = ""): string => path.join(SHOTS, `days-real-${String(++shots).padStart(2, "0")}-${name}-${tag}${more}.png`);

/** A picture of the page as it stands: the bar, the card and the town. */
async function snap(page: Page, name: string, tag: string): Promise<void> {
  if (SHOTS === "") return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await steady(page);
  await page.screenshot({ path: picture(name, tag) });
}

/** Li Da is still reporting the delivery as he walks back under the open card. */
async function checkDeliveryLine(page: Page, phrase: string): Promise<void> {
  await expect.poll(() => page.evaluate((part) => {
    const { view } = window.__lantern;
    const canvas = view.canvas?.getBoundingClientRect();
    if (!canvas || !view.texts().bubbles.some((text) => text.includes(part))) return false;
    const covers = Array.from(document.querySelectorAll(".slip, .chip-act"), (node) => node.getBoundingClientRect());
    if (covers.length < 2 || covers.some((rect) => !rect.width || !rect.height)) return false;
    return view.speechBoxes().every((box) => {
      const x = canvas.left + box.x;
      const y = canvas.top + box.y;
      return covers.every((b) => x >= b.right || y >= b.bottom || x + box.w <= b.left || y + box.h <= b.top);
    });
  }, phrase)).toBe(true);
}

/** Two pictures of the preparation board: the column scrolled to it at the size of the page, and the whole of it in a page made tall enough to hold it. */
async function snapBoard(page: Page, name: string, tag: string, size: { width: number; height: number }): Promise<void> {
  if (SHOTS === "") return;
  mkdirSync(SHOTS, { recursive: true });
  const board = page.getByTestId("board");
  await board.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: picture(name, tag) });
  await page.setViewportSize({ width: size.width, height: 1900 });
  await board.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(600);
  await board.screenshot({ path: picture(name, tag, "-whole") });
  await page.setViewportSize(size);
}

/** Opens the preparation board in the column, if it is shut, and waits until its numbers are in view. */
async function openBoard(page: Page): Promise<void> {
  const toggle = page.getByTestId("board-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("board-bridge")).toBeVisible();
}

test.describe("the days after the first, on the real core, in Chinese on the light theme", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 760 } });

  test("the morning of the second day: a later batch of bamboo is promised, and the bar and the board say what the real frame has", async ({ lantern }) => {
    test.setTimeout(600_000);
    const page = lantern.page;
    // five past seven: the bar was on the timber while the bamboo waited, and goes back to it when its window opens at seven
    const recording = recordFollower(2, 7, 5);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "second morning", recording);
    const frame = await frameOf(page);
    expect(frame.time).toMatchObject({ day: 2, hour: 7 });
    // the second batch is promised and the first lies at the bridge: the rest of the bamboo is the task that is followed, and it waits
    expect(frame.tracked).toBe("t_bamboo_rest");
    const task = frame.tasks.find((t) => t.id === "t_bamboo_rest");
    expect(task).toMatchObject({ state: "open", action: null });
    expect(task?.window).toMatchObject({ day: 2, place: "p_bridge" });
    await expect(page.getByTestId("topbar-task-text")).toHaveText("凑齐竹子");
    const card = page.getByTestId("task-card");
    await expect(card).toHaveAttribute("data-id", "t_bamboo_rest");
    await expect(page.getByTestId("task-why")).toHaveText("修桥共需十根竹料。桥边已有四根，另有四根等李大送来。");
    await expect(page.getByTestId("task-next")).toHaveText("李大答应再送四根竹料。届时到桥边查收。");
    await expect(page.getByTestId("task-window")).toHaveText("石桥，辰时 07:00 到 10:00"); // today: the day is left out
    await expect(page.getByTestId("task-do")).toHaveCount(0); // nothing to do but be there
    await snap(page, "second-morning-bar", "zh-light-1280x760");
    await openBoard(page);
    await expect(page.locator('[data-testid="board-material"][data-item="bamboo"]')).toHaveAttribute("data-site", "4");
    await expect(page.locator('[data-testid="board-material"][data-item="bamboo"]')).toHaveAttribute("data-need", "10");
    await expect(page.locator('[data-testid="board-material"][data-item="bamboo"]')).toContainText("要十根");
    await expect(page.locator('[data-testid="board-material"][data-item="timber"]')).toHaveAttribute("data-site", "0");
    await expect(page.locator('[data-testid="board-material"][data-item="timber"]')).toHaveAttribute("data-need", "8");
    await expect(page.getByTestId("board-tab-truth")).toHaveAttribute("data-state", "open");
    await expect(page.locator('[data-testid="board-material"][data-item="bamboo"]')).toHaveAttribute("data-promised", "8");
    await expect(page.locator('[data-testid="board-material"][data-item="bamboo"]')).toHaveAttribute("data-delivered", "4");
    await snapBoard(page, "second-morning-board", "zh-light-1280x760", { width: 1280, height: 760 });
    expect(lantern.pageErrors).toEqual([]);
  });

  // Resuming the save advances one tick. The host checks ?until on the next clock
  // tick, when Li Da has unloaded and taken his first step, still at the bridge.
  for (const [where, ticks, phrase] of [["bridge", 2, "李大还在桥边"], ["road", 26, "李大正往家走"]] as const) {
    test(`the last two poles can be requested from Li Da on the ${where} after he unloads`, async ({ lantern }) => {
      test.setTimeout(600_000);
      const page = lantern.page;
      const recording = recordFollower(2, 8, 2);
      const stop = recording.tick + ticks;
      await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "second delivery", recording, stop);
      const next = page.getByTestId("task-next");
      expect((await frameOf(page)).site.bamboo).toBe(4);
      await expect(next).toContainText("李大正送四根竹料去桥边");
      await expect(page.getByTestId("task-window")).toHaveText("石桥，辰时 07:00 到 10:00");
      await expect(page.getByTestId("task-do")).toHaveCount(0);
      if (where === "bridge") await snap(page, "bamboo-on-the-way", "zh-light-1280x760");
      await letGo(page);
      await page.waitForFunction(() => window.__lantern.client.state.paused, undefined, { timeout: 30_000 });
      expect(await page.evaluate(() => window.__lantern.client.state.simTick)).toBe(stop);
      expect((await frameOf(page)).site.bamboo).toBe(8);
      await expect(next).toContainText(phrase);
      await expect(next).toContainText("还差两根");
      await expect(page.getByTestId("task-window")).toHaveCount(0);
      await expect(page.getByTestId("task-do")).toHaveText("请李大帮忙");
      await checkDeliveryLine(page, "竹料都码在桥边了");
      await snap(page, `bamboo-${where}`, "zh-light-1280x760");
      await lantern.switchLang("en");
      await expect(next).toContainText(where === "bridge" ? "remaining 2" : "on his way home");
      await checkDeliveryLine(page, "stacked the bamboo");
      if (where === "road") await snap(page, "bamboo-road", "en-light-1280x760");
      await lantern.switchLang("zh");
      await page.getByTestId("task-do").click();
      await page.getByTestId("btn-pause").click();
      await expect(page.getByTestId("talk-badge")).toHaveAttribute("data-npc", "li_da", { timeout: 90_000 });
      await openRequest(page, "material");
      await expect(page.getByTestId("request-asks")).toContainText("两根");
      await page.getByTestId("request-confirm").click();
      await expect(page.getByTestId("request-result")).toHaveAttribute("data-ok", "true");
      await leaveTalk(page);
      await page.waitForFunction(() => (window.__lantern.client.state.frame as unknown as Seen).site.bamboo === 10, undefined, { timeout: 120_000 });
      expect((await frameOf(page)).tasks.find((t) => t.id === "t_bamboo_rest")).toMatchObject({ state: "done", action: null, window: null });
      expect(lantern.pageErrors).toEqual([]);
    });
  }

  test("a delivery held up by rain has no repeat request or invented appointment", async ({ lantern }) => {
    test.setTimeout(720_000);
    const page = lantern.page;
    const recording = recordFollower(4, 19, 41, 2);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "bamboo in the rain", recording);
    expect((await frameOf(page)).site.bamboo).toBe(0);
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_bamboo_first");
    await expect(page.locator(".slip-head").getByTestId("task-state")).toHaveText("等雨停");
    await expect(page.getByTestId("task-next")).toContainText("等雨停后再到桥边查收");
    await expect(page.getByTestId("task-why")).toContainText("十根竹料");
    await expect(page.getByTestId("task-do")).toHaveCount(0);
    await expect(page.getByTestId("task-window")).toHaveCount(0);
    await snap(page, "bamboo-rain", "zh-light-1280x760");
    await lantern.switchLang("en");
    await expect(page.locator(".slip-head").getByTestId("task-state")).toHaveText("waiting for rain to stop");
    await expect(page.getByTestId("task-next")).toContainText("Check the bridge when it clears");
    await snap(page, "bamboo-rain", "en-light-1280x760");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the lane behind the temple shows the hours and counts finished helpers at the gate", async ({ lantern }) => {
    test.setTimeout(720_000);
    const page = lantern.page;
    const recording = recordFollower(5, 12, 8, 2);
    const stop = recording.tick + (14 * 60 + 45 - (12 * 60 + 8)) * 2;
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "waiting at the temple", recording, stop);
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_detour");
    await expect(page.getByTestId("task-do")).toHaveCount(0);
    await expect(page.getByTestId("task-window")).toContainText("13:00 到 17:00");
    await expect(page.getByTestId("task-next")).toContainText("13:00，帮手去庙后挂灯");
    await snap(page, "temple-wait", "zh-light-1280x760");
    await letGo(page);
    await page.waitForFunction((t) => window.__lantern.client.state.paused && window.__lantern.client.state.simTick === t, stop, { timeout: 120_000 });
    await expect(page.getByTestId("task-next")).toContainText("已有两人收工");
    await expect(page.getByTestId("task-do")).toHaveCount(0);
    await snap(page, "temple-two", "zh-light-1280x760");
    await lantern.switchLang("en");
    await expect(page.getByTestId("task-next")).toContainText("2 helpers are done");
    await lantern.switchLang("zh");
    await letGo(page);
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_festival_night", { timeout: 60_000 });
    await expect(page.getByTestId("task-changed")).toHaveText("「准备绕路」已办妥。接下来是「灯会之夜」");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the lane behind the temple sends word when the manager is following a different task", async ({ lantern }) => {
    test.setTimeout(720_000);
    const page = lantern.page;
    const recording = recordFollower(4, 14, 25, 1);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "leaving the temple", recording, recording.tick + 24);
    await expect(page.getByTestId("task-next")).toContainText("已有一人收工");
    await page.getByTestId("task-more").locator("summary").click();
    await page.locator('[data-testid="task-other"][data-id="t_tell_town"]').getByTestId("task-track").click();
    await page.evaluate(() => window.__lantern.play.goTo({ x: 27, y: 15, place: "p_bridge" }));
    await letGo(page);
    const notice = page.getByTestId("game-note").filter({ hasText: "庙后的灯已挂好" });
    await expect(notice).toHaveCount(1, { timeout: 60_000 });
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_tell_town");
    await snap(page, "temple-ready", "zh-light-1280x760");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the morning of the third day: the bridge waits for the work, and the truth and the peace are still to come", async ({ lantern }) => {
    test.setTimeout(600_000);
    const page = lantern.page;
    // five past eight: the helpers have been asked and are on their way, and the window of the work is the one that closes soonest, so the work
    // is the task that is followed (before eight the promises that fall due this morning have the bar, and the follower keeps them)
    const recording = recordFollower(3, 8, 5);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "third morning", recording);
    const frame = await frameOf(page);
    expect(frame.time).toMatchObject({ day: 3, hour: 8 });
    expect(frame.tracked).toBe("t_work_3");
    // the lead on how the bridge broke has been on since the second afternoon and the peace since six this morning: they wait for the days;
    // the follower holds something that bears on what one of the town says of the night, so there is a task to put it to them;
    // Granny Li is at the temple until nine and can be asked what the two families have against each other;
    // the promises that are not kept yet have the button on the day they fall due, and not before
    expect(frame.tasks.filter((t) => t.state === "open" && !t.id.startsWith("t_keep_")).map((t) => t.id)).toEqual(["t_work_3", "t_how_broke", "t_face", "t_tell_town", "t_old_account", "t_make_peace"]);
    const owed = frame.tasks.filter((t) => t.id.startsWith("t_keep_") && t.state === "open");
    expect(owed.length).toBeGreaterThan(0);
    expect(owed.every((t) => (t.action === null) === (t.window?.day !== 3))).toBe(true);
    expect(frame.site).toEqual({ bamboo: 10, timber: 8 });
    expect(frame.board.truth.state).toBe("open");
    expect(frame.board.peace).toMatchObject({ state: "open", witnessed: false });
    await expect(page.getByTestId("topbar-task-text")).toHaveText("第三天早上开工");
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_work_3");
    await expect(page.getByTestId("task-next")).toHaveText("早上到桥边看帮手开工。");
    await expect(page.getByTestId("task-window")).toHaveText("石桥，辰时 08:00 到 12:00");
    await expect(page.getByTestId("task-do")).toHaveCount(1); // the button came at seven, an hour before the window
    await expect(page.getByTestId("task-why")).toHaveText("按现有人手算，还需两个早上才能完工。");
    await snap(page, "third-morning-bar", "zh-light-1280x760");
    await openBoard(page);
    await expect(page.getByTestId("board-site")).toHaveAttribute("data-bamboo", "10");
    await expect(page.getByTestId("board-site")).toHaveAttribute("data-timber", "8");
    await expect(page.getByTestId("board-both")).toHaveCount(0); // both families have someone: nothing to warn of
    await expect(page.getByTestId("board-helper")).toHaveText(["李家一人", "周家一人", "别家三人"]);
    await expect(page.getByTestId("board-helpers").locator(".helper-total")).toHaveText("有五人");
    await expect(page.getByTestId("board-helpers").locator(".helper-total")).toHaveAttribute("data-need", "5");
    await expect(page.getByTestId("board-hours")).toHaveAttribute("data-done", "0");
    await expect(page.getByTestId("board-hours")).toContainText("要十个钟头");
    await expect(page.getByTestId("board-window")).toContainText("第三天 辰时 08:00 到 12:00，石桥");
    await expect(page.getByTestId("board-tab-truth")).toHaveAttribute("data-state", "open");
    await page.getByTestId("board-tab-peace").click();
    await expect(page.getByTestId("board-peace")).toHaveAttribute("data-state", "open");
    await expect(page.getByTestId("peace-act")).toHaveCount(4);
    await expect(page.getByTestId("peace-act").nth(0)).toHaveAttribute("data-done", "true"); // the heads stopped accusing at the teahouse
    await expect(page.getByTestId("peace-act").nth(1)).toHaveAttribute("data-done", "false");
    await page.getByTestId("board-toggle").click();
    await snapBoard(page, "third-morning-board", "zh-light-1280x760", { width: 1280, height: 760 });
    // it goes on from the recording: the world is let go and the five helpers work at the bridge. An hour each makes five of the ten hours
    // on this morning, and the board says so; the other five are the work of the fourth morning
    await page.getByTestId("board-toggle").click();
    await page.getByTestId("btn-pause").click();
    await page.waitForFunction(() => window.__lantern.client.state.paused === false, undefined, { timeout: 30_000 });
    await page.waitForFunction(() => (window.__lantern.client.state.frame as unknown as Seen).board.hours.done >= 5, undefined, { timeout: 240_000, polling: 500 });
    await openBoard(page);
    const done = await frameOf(page);
    expect(done.board.hours.done).toBe(5);
    await expect(page.getByTestId("board-hours")).toHaveAttribute("data-done", "5");
    await expect(page.getByTestId("board-hours").locator(".tally")).toHaveAttribute("data-n", "5");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the evening of the fifth day: the truth is told, the table is laid, everything is done and the festival night is the task", async ({ lantern }) => {
    test.setTimeout(900_000);
    const page = lantern.page;
    const recording = recordFollower(5, 17, 40); // the truth is told at the teahouse at a quarter past five, and the table laid there
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "fifth evening", recording);
    const frame = await frameOf(page);
    expect(frame.time).toMatchObject({ day: 5, hour: 17 });
    expect(frame.tracked).toBe("t_festival_night");
    expect(frame.board.hours).toEqual({ done: 10, need: 10 });
    await expect(page.getByTestId("topbar-task-text")).toHaveText("灯会之夜");
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_festival_night");
    await expect(page.getByTestId("task-window")).toHaveText("石桥，酉时 18:00 到 21:00");
    await snap(page, "fifth-evening-bar", "zh-light-1280x760");
    await openBoard(page);
    for (const tab of ["board-toggle", "board-tab-truth", "board-tab-peace"]) await expect(page.getByTestId(tab)).toHaveAttribute("data-state", "done");
    await page.getByTestId("board-tab-truth").click();
    await expect(page.getByTestId("truth-state")).toHaveAttribute("data-state", "done");
    await page.getByTestId("board-tab-peace").click();
    await expect(page.getByTestId("peace-state")).toHaveAttribute("data-state", "done");
    await page.getByTestId("board-toggle").click();
    await snapBoard(page, "fifth-evening-board", "zh-light-1280x760", { width: 1280, height: 760 });
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the paper and the night, on the real core, in Chinese on the light theme", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 760 } });

  test("the paper of the second morning, the summary of the second night and the paper of the third morning come from the real core and hold the world", async ({ lantern }) => {
    test.setTimeout(1_500_000);
    const page = lantern.page;
    const recording = recordFollower(2, 6, 55);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "before the second morning", recording);
    expect((await frameOf(page)).time).toMatchObject({ day: 2, hour: 6, minute: 55 });
    await expect(page.getByTestId("gazette")).toHaveCount(0);
    await asPlayer(page);
    await letGo(page);

    // --- seven o'clock of the second day: the paper, with the headline of the delivery and what is on today
    const paper = page.getByTestId("gazette");
    await expect(paper).toBeVisible({ timeout: 180_000 });
    let kept = await keptOf(page);
    expect(kept.gazette?.day).toBe(2);
    expect(kept.gazette?.head.kind).toBe("delivery");
    await expect(page.getByTestId("gazette-title")).toHaveText("镇报");
    await expect(page.getByTestId("gazette-issue")).toContainText("第二天");
    await expect(page.getByTestId("gazette-head")).toHaveText(kept.gazette?.head.text.zh ?? "");
    await expect(page.getByTestId("gazette-item")).toHaveText((kept.gazette?.news ?? []).map((item) => item.text.zh));
    await expect(page.getByTestId("gazette-talk-line")).toHaveCount(kept.gazette?.talk.length ?? 0);
    expect(kept.gazette?.talk.length).toBeGreaterThanOrEqual(1);
    // what is on today is the task the top bar follows, with its time and place
    const frame = await frameOf(page);
    expect(kept.gazette?.today?.id).toBe(frame.tracked);
    await expect(page.getByTestId("gazette-today")).toHaveAttribute("data-id", frame.tracked ?? "");
    await expect(page.getByTestId("gazette-today-task")).toHaveText(await page.getByTestId("topbar-task-text").innerText());
    // the hours are in figures, and the day is not said again on the paper of that day
    await expect(page.getByTestId("gazette-today-when")).toHaveText(/(卯|辰|巳|午|未|申|酉|戌)时 \d\d:\d\d 到 \d\d:\d\d$/);
    // it holds the world: the clock stands, the bar says so, and the card stays while the frames go on
    expect(await holdOn(page)).toBe(true);
    await expect(page.getByTestId("status")).toHaveText("已暂停");
    const held = await frameOf(page);
    await page.waitForTimeout(1500);
    expect((await frameOf(page)).time).toEqual(held.time);
    await expect(paper).toBeVisible();
    await snap(page, "paper-second-morning", "zh-light-1280x760");
    await page.getByTestId("gazette-done").click();
    await expect(paper).toHaveCount(0);
    await page.waitForFunction(() => window.__lantern.client.state.paused === false, undefined, { timeout: 30_000 });

    // --- dusk of the second day: the summary of the night, which holds the world as well
    const night = page.getByTestId("night");
    await expect(night).toBeVisible({ timeout: 420_000 });
    kept = await keptOf(page);
    expect(kept.night?.day).toBe(2);
    await expect(page.getByTestId("night-issue")).toContainText("第二天");
    await expect(page.getByTestId("night-changed-text")).toHaveText(kept.night?.changed.text.zh ?? "");
    await expect(page.getByTestId("night-blocked")).toHaveAttribute("data-id", kept.night?.blocked?.id ?? "");
    await expect(page.getByTestId("night-step")).toHaveAttribute("data-id", kept.night?.step?.id ?? "");
    if (kept.night?.step?.window != null) expect(kept.night.step.window.day).toBe(3); // tomorrow
    await expect(page.getByTestId("night-blocked-text")).not.toHaveText("");
    await expect(page.getByTestId("night-step-text")).not.toHaveText("");
    expect(await holdOn(page)).toBe(true);
    await expect(page.getByTestId("status")).toHaveText("已暂停");
    await snap(page, "night-second-night", "zh-light-1280x760");
    await page.getByTestId("night-done").click();
    await expect(night).toHaveCount(0);
    await page.waitForFunction(() => window.__lantern.client.state.paused === false, undefined, { timeout: 30_000 });

    // --- seven o'clock of the third day: another paper, the issue of that day
    await expect(paper).toBeVisible({ timeout: 300_000 });
    await expect(page.getByTestId("gazette-issue")).toContainText("第三天");
    kept = await keptOf(page);
    expect(kept.gazette?.day).toBe(3);
    await expect(page.getByTestId("gazette-head")).toHaveText(kept.gazette?.head.text.zh ?? "");
    await expect(paper).toHaveAttribute("data-day", "3");
    await snap(page, "paper-third-morning", "zh-light-1280x760");
    await page.keyboard.press("Escape");
    await expect(paper).toHaveCount(0);
    expect(await holdOn(page)).toBe(false);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the third day: the step that looks under the bridge walks to where the water can be seen, and looks there", async ({ lantern }) => {
    test.setTimeout(600_000);
    const page = lantern.page;
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "under the bridge", recordFollower(3, 8, 5));
    const act = page.getByTestId("task-do");
    await page.getByTestId("task-more").locator("summary").click();
    await page.locator('[data-testid="task-other"][data-id="t_how_broke"]').getByTestId("task-track").click();
    await letGo(page);
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_how_broke", { timeout: 60_000 });
    await expect(act).toHaveText("去看桥下的水面");
    await act.click();
    const looks = (): Promise<readonly string[]> => page.evaluate(() => window.__lantern.play.view?.player?.look ?? []);
    await expect.poll(looks, { timeout: 120_000 }).toContain("p_under_bridge");
    await snap(page, "under-the-bridge", "zh-light-1280x760");
    await act.click();
    await expect.poll(looks, { timeout: 120_000 }).not.toContain("p_under_bridge");
    await expect(page.getByTestId("host-notice")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the setting that turns the night off keeps the card from coming, and the paper of the morning still does", async ({ lantern }) => {
    test.setTimeout(900_000);
    const page = lantern.page;
    const recording = recordFollower(2, 20, 55);
    await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "before the second night", recording);
    await asPlayer(page);
    await page.evaluate(() => window.__lantern.play.flows.setNightOn(false));
    await letGo(page);
    // the dusk of the second day goes by with no card, and the morning after has its paper
    await expect(page.getByTestId("gazette")).toBeVisible({ timeout: 300_000 });
    await expect(page.getByTestId("gazette-issue")).toContainText("第三天");
    expect((await keptOf(page)).night).toBeNull();
    await expect(page.getByTestId("night")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});


test.describe("ferry findings and reconsidering the bridge", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 760 } });

  const routes = [
    { variant: "v_boat", hour: 13, minute: 40, first: "scratches", other: "impact", substitute: "pole" },
    { variant: "v_flood", hour: 13, minute: 41, first: "scratches", other: "water", substitute: "timber" },
    { variant: "v_drunk", hour: 14, minute: 56, first: "print", other: "crossing", substitute: "wine" },
  ] as const;

  for (const { variant, hour, minute, first, other, substitute } of routes) {
    test(`ferry close-up in ${variant} waits for a finding`, async ({ lantern }) => {
      test.setTimeout(540_000);
      const page = lantern.page;
      const get = (id: string) => page.getByTestId(id);
      const ferry = async () => {
        await get("verb-look").click();
        await page.locator('[data-testid="picker-look"] [data-id="t_he_boat"]').click();
      };
      const count = () => page.evaluate(() => (window.__lantern.client.state.frame as unknown as { notebook: unknown[] }).notebook.length);
      // Each recording ends just after the promise to the boatman, before starting the look.
      await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, variant, recordFollower(2, hour, minute, variant));
      const before = await count();
      await ferry();
      await letGo(page);
      const sheet = get("boat-inspection");
      await expect(sheet).toHaveAttribute("data-state", "looking", { timeout: 90_000 });
      await expect(get("boat-confirm")).toBeDisabled();
      for (const place of ["bow", "side", "rope", "clear"]) await expect(get(`boat-${place}`)).toBeVisible();
      await expect(get("boat-scene").locator("img")).toHaveAttribute("alt", "停在渡口的木船");
      expect(await count()).toBe(before);
      if (variant === "v_boat") {
        await get("boat-side").click();
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);
        const save = await page.evaluate(() => window.__lantern.client.save("unconfirmed close-up"));
        expect((await page.evaluate((id) => window.__lantern.client.load(id), save.id)).match).toBe(true);
        const tick = await page.evaluate(() => window.__lantern.client.state.simTick);
        await ferry();
        await expect(sheet).toHaveAttribute("data-state", "looking");
        expect(await page.evaluate(() => window.__lantern.client.state.simTick)).toBe(tick);
      }
      const clear = variant === "v_drunk";
      await get(clear ? "boat-side" : "boat-clear").click();
      await get("boat-confirm").click();
      await expect(sheet).toHaveAttribute("data-state", "looking");
      expect(await count()).toBe(before);
      await get(clear ? "boat-clear" : "boat-side").click();
      await expect(sheet).toHaveAttribute("data-state", "selected");
      await snap(page, `ferry-${variant}`, "zh-light-1280x760");
      await get("boat-confirm").click();
      await expect(sheet).toHaveAttribute("data-state", clear ? "empty" : "marked");
      expect(await count()).toBe(before + (clear ? 0 : 1));
      if (clear) {
        await expect(get("boat-inspection-note")).toHaveCount(0);
        await get("boat-done").click();
        await get("btn-notebook").click();
        await expect(get("case-open-scratches")).toHaveCount(0);
        await expect(get("case-open-print")).toHaveCount(1);
      } else {
        await get("boat-inspection-note").click();
        await get("case-open-scratches").click();
        await get("case-answer-certain").click();
        await expect(get("case-lead")).toContainText("第三天");
        await expect(get("case-other-impact")).toHaveCount(0);
        await get("case-alone").click();
        await expect(get("case-feedback")).toHaveAttribute("data-state", "wrong");
        await get("case-answer-open").click();
        await expect(get("case-feedback")).toHaveAttribute("data-state", "correct");
      }
      expect(lantern.pageErrors).toEqual([]);
    });

    test(`case notes in ${variant} remember the first reading and allow a different comparison`, async ({ lantern }) => {
      test.setTimeout(720_000);
      const page = lantern.page;
      const get = (id: string) => page.getByTestId(id);
      await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, variant, recordFollower(4, 16, 0, variant));
      const tick = await page.evaluate(() => window.__lantern.client.state.simTick);
      await get("btn-notebook").click();
      const statementCount = await get("workspace-statement-count").innerText();
      await get(`case-open-${first}`).click();
      await get("case-answer-certain").click();
      const original = await get("case-first").innerText();
      await get(`case-other-${other}`).click();
      await expect(get("case-feedback")).toHaveAttribute("data-state", "wrong");
      await expect(get("case-original")).toHaveCount(2);
      const followUp = async (kind: string, last: string) => {
        const dialog = get(`case-talk-${kind}`);
        await dialog.locator(":scope > summary").click();
        await expect(dialog.locator("details p")).toBeHidden();
        await dialog.locator("details summary").click();
        await expect(dialog.locator("details p")).toContainText(last);
        await expect(get("case-feedback")).toHaveAttribute("data-state", "wrong");
        await snap(page, `interview-${kind}`, "zh-light-1280x760");
        await dialog.locator(":scope > summary").click();
      };
      if (variant === "v_drunk") await followUp("crossing", "挡住了");
      if (variant === "v_boat") {
        await expect(get("case-original").last()).toContainText("小满");
        await followUp("impact", "哪家的船");
        await snap(page, "collision-first", "zh-light-1280x760");
      }
      await get("case-back").click();
      await get(`case-other-${substitute}`).click();
      await expect(get("case-original").last()).toHaveAttribute("data-kind", substitute);
      await expect(get(`case-talk-${other}`)).toHaveCount(0);
      if (variant === "v_boat") await followUp("pole", "船篙");
      await get("case-answer-open").click();
      await expect(get("case-feedback")).toHaveAttribute("data-state", "correct");
      await get("case-back").click();
      await get(`case-other-${other}`).click();
      await expect(get("case-first")).toHaveText(original);
      if (variant === "v_flood") {
        await expect(get("case-review")).not.toContainText("小满");
        await get("case-answer-open").click();
        await expect(get("case-feedback")).toHaveAttribute("data-state", "correct");
        await snap(page, "flood-switch", "zh-light-1280x760");
        await get("case-switch").click();
        await get("case-answer-open").click();
        await get("case-other-overflow").click();
        await expect(get("case-feedback")).toHaveAttribute("data-state", "wrong");
        await followUp("overflow", "栏杆");
      }
      await get("case-answer-limited").click();
      await expect(get("case-feedback")).toHaveAttribute("data-state", "correct");
      await snap(page, `revised-${variant}`, "zh-light-1280x760");
      await expect(get("workspace-statement-count")).toHaveText(statementCount);
      expect(await page.evaluate(() => window.__lantern.client.state.simTick)).toBe(tick);
      if (variant === "v_boat") {
        const save = await page.evaluate(() => window.__lantern.client.save("two readings"));
        expect((await page.evaluate((id) => window.__lantern.client.load(id), save.id)).match).toBe(true);
        if ((await get("notebook").getAttribute("data-open")) !== "true") await get("btn-notebook").click();
        if (!(await get("case-review").isVisible())) await get("case-open-scratches").click();
        await expect(get("case-first")).toHaveText(original);
        await expect(get("case-answer-limited")).toHaveAttribute("aria-pressed", "true");
        await lantern.switchLang("en");
        await page.setViewportSize({ width: 1200, height: 600 });
        await expect(get("case-original").last()).toContainText("Xiaoman");
        await snap(page, "revised-boat", "en-light-1200x600");
      }
      await get("case-statement").click();
      await expect(get("workspace-statement")).toBeVisible();
      await expect(get("workspace-statement-count")).toHaveText(statementCount);
      expect(lantern.pageErrors).toEqual([]);
    });
  }
});
