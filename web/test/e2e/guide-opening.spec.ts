import { readFileSync } from "node:fs";
import { steady } from "../support/steady.ts";
import { MIN_WINDOW } from "../../src/page/ui/window.ts";
import type { CallOp, Replay } from "../../src/shared/protocol.ts";
import { validateReplay } from "../../src/shared/replay.ts";
import { expect, test } from "../support/fixtures.ts";
import { contrast } from "../support/slice.ts";
import { byAnotherVersion, readSaved, tamper, writeSaved } from "../support/stored-saves.ts";

// The opening page is the first thing a player sees. These tests open the test build with no game named in the address, which is
// how the real page opens, and the game behind the page is the slice that the core names.
test.use({ map: true });

const OPENING = "pace=60";

/**
 * The ledger is opened at the peace and has the grudge that the core set on the incense, and then it is shut. The opening page lies over the game
 * and the ledger is behind it, so the bookmark is pressed by the page's own click and not by a pointer.
 */
async function expectGrudge(page: import("@playwright/test").Page, grudge: number): Promise<void> {
  await page.getByTestId("board-tab-peace").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("peace-meter")).toHaveAttribute("value", String(grudge));
  await expect(page.getByTestId("peace-grudge")).toHaveText(`Grudge ${grudge}`);
  await page.getByTestId("board-tab-peace").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("board")).toHaveAttribute("data-open", "false");
}

/** Opens the page as a player does: no game named, so the opening page and the world held behind it. */
async function openPage(lantern: import("../support/fixtures.ts").LanternPage, query = OPENING): Promise<void> {
  await lantern.page.goto(`${lantern.servers.app.origin}/?${query}`);
  await lantern.waitReady();
  await expect(lantern.page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
}

test.describe("the opening page", () => {
  test("says what the game is for in a title, a chapter, one line and three things, in both languages and both themes, and holds the world", async ({ lantern }) => {
    const page = lantern.page;
    await openPage(lantern);
    const words = {
      en: {
        title: "Lantern Eve",
        chapter: "The Broken Bridge, Five Days",
        goal: "Five days until the festival. Part of the bridge railing gave way last night, and the Lis and Zhous are already quarrelling. Your first task as Chengxi's new festival manager is to find a way across the river for the lantern parade.",
        things: ["Repairs", "Truth", "Peace"],
        start: "Start",
        cont: "Continue",
        gallery: "Recordings",
        settings: "Settings",
        none: "No saved game yet",
      },
      zh: {
        title: "灯会前夕",
        chapter: "断桥篇，五日",
        goal: "离灯会只剩五天。昨夜，澄溪镇的石桥断了一截栏杆。今早，李、周两家已为此争了起来。你刚接下灯会总管的差事，得先替游灯的队伍备好一条过河的路。",
        things: ["修桥", "说清", "说和"],
        start: "开始",
        cont: "继续",
        gallery: "录像馆",
        settings: "设置",
        none: "还没有存档",
      },
    } as const;
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((choice) => document.documentElement.setAttribute("data-theme", choice), theme);
      for (const lang of ["en", "zh"] as const) {
        await page.getByTestId("opening").getByTestId(`lang-${lang}`).click();
        const w = words[lang];
        await expect(page.getByTestId("opening-title")).toHaveText(w.title);
        await expect(page.getByTestId("opening-chapter")).toHaveText(w.chapter);
        await expect(page.getByTestId("opening-goal")).toHaveText(w.goal);
        await expect(page.getByTestId("opening-things").locator("strong")).toHaveText([...w.things]);
        await expect(page.getByTestId("opening-start")).toHaveText(w.start);
        await expect(page.getByTestId("opening-continue")).toHaveText(w.cont);
        await expect(page.getByTestId("opening-gallery")).toHaveText(w.gallery);
        await expect(page.getByTestId("opening-settings")).toHaveText(w.settings);
        // Start and Continue are the main buttons, and the gallery and the settings come after them.
        const start = await page.getByTestId("opening-start").boundingBox();
        const gallery = await page.getByTestId("opening-gallery").boundingBox();
        expect(start?.height ?? 0).toBeGreaterThan(gallery?.height ?? 99);
        expect(start?.y ?? 0).toBeLessThan(gallery?.y ?? 0);
        // There is nothing to continue yet, and the page says so.
        await expect(page.getByTestId("opening-continue")).toBeDisabled();
        await expect(page.getByTestId("opening-continue-note")).toHaveText(w.none);
        await expect(page.locator("html")).toHaveAttribute("lang", lang === "zh" ? "zh-CN" : "en");
        for (const selector of ['[data-testid="opening-goal"]', '[data-testid="opening-chapter"]', '[data-testid="opening-start"]', '[data-testid="opening-continue-note"]']) {
          expect(await contrast(page, selector), `${theme} ${lang} ${selector}`).toBeGreaterThan(theme === "dark" && selector.includes("start") ? 3 : 4.5);
        }
      }
    }
    // The world has not run: the page that is behind this one is held at the first tick, however long the page is open.
    await page.waitForTimeout(1200);
    const held = await page.evaluate(() => ({ tick: window.__lantern.client.state.simTick, paused: window.__lantern.client.state.paused }));
    expect(held).toEqual({ tick: 0, paused: true });
    // A tab that is hidden and shown again does not let it go.
    await lantern.setVisibility("hidden");
    await lantern.setVisibility("visible");
    await page.waitForTimeout(600);
    expect(await lantern.tick()).toBe(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("starts the core's game `slice` when Start is pressed: its seed, its config with the texts in it, and the first task", async ({ lantern }) => {
    const page = lantern.page;
    await page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));
    await openPage(lantern);
    await page.getByTestId("opening-start").click();
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await expect(page.getByTestId("status")).toHaveText("running");
    await lantern.waitForTick(40);
    // The seed and the config are the core's: the page never said them.
    const state = await page.evaluate(() => ({ seed: window.__lantern.client.state.seed, scenario: window.__lantern.client.state.scenario, preset: window.__lantern.client.state.preset }));
    expect(state).toEqual({ seed: 492, scenario: "bridge", preset: "slice" });
    const replay = await lantern.exportReplay();
    expect(replay.header.seed).toBe(492);
    expect(replay.header.config).toMatchObject({ variant: "v_boat", opening: "op_li_er_hearsay", weather_heavy: 0 });
    // The page learned the seed from the host, and the menu lists it with the numbers of the game.
    await expect(page.getByTestId("seed")).toHaveText("492");
    // And it is the slice: the elder's first job is the first task of the frame.
    await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_bamboo_first");
    await expect(page.getByTestId("task-text")).toHaveText("Get the first load of bamboo from the Li family");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("has the board say the peace as it stands from the first frame: the grudge the two heads hold, and not a peace of 100% before the first tick", async ({ lantern }) => {
    const page = lantern.page;
    await page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));
    await openPage(lantern);
    // The world is held at the first tick behind the opening page, and the frame it has shown has the grudge that the first tick sets.
    expect(await lantern.tick()).toBe(0);
    const grudge = (): Promise<number | null> => page.evaluate(() => (window.__lantern.client.state.frame as unknown as { board: { peace: { grudge: number | null } } }).board.peace.grudge);
    const first = (await grudge()) ?? 0;
    expect(first).toBeGreaterThan(0);
    await expectGrudge(page, first);
    await page.getByTestId("opening-start").click();
    await expect(page.getByTestId("status")).toHaveText("running");
    await lantern.waitForTick(5);
    expect(await grudge()).toBe(first);
    await expectGrudge(page, first);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("keeps the choices of the settings, and a page that is told not to show the tutorial begins without it", async ({ lantern }) => {
    const page = lantern.page;
    await openPage(lantern);
    await page.getByTestId("opening-settings").click();
    const settings = page.getByTestId("settings");
    await expect(settings).toBeVisible();
    const hints = settings.getByTestId("setting-hints").locator("input");
    const tutorial = settings.getByTestId("setting-tutorial").locator("input");
    await expect(hints).toBeChecked();
    await expect(tutorial).toBeChecked();
    await tutorial.uncheck();
    await hints.uncheck();
    expect(await page.evaluate(() => [localStorage.getItem("lantern.tutorial"), localStorage.getItem("lantern.hints")])).toEqual(["skipped", "off"]);
    await page.getByTestId("opening").getByTestId("lang-zh").click();
    await expect(settings.locator("h2")).toHaveText("设置");
    await expect(settings.getByTestId("setting-hints")).toContainText("画面上的提示");
    await expect(settings.getByTestId("setting-tutorial")).toContainText("第一天的带教");
    await page.getByTestId("settings-close").click();
    await expect(settings).toHaveCount(0);
    await page.getByTestId("opening-start").click();
    // Without the tutorial the world runs at once.
    await expect(page.getByTestId("tutorial-card")).toHaveCount(0);
    await expect(page.getByTestId("status")).toHaveText("进行中");
    await lantern.waitForTick(30);
    // The hints are off, and a viewer who turned them on again finds the choice kept after a reload.
    await page.reload();
    await lantern.waitReady();
    await page.getByTestId("opening-settings").click();
    await expect(page.getByTestId("setting-hints").locator("input")).not.toBeChecked();
    await expect(page.getByTestId("setting-tutorial").locator("input")).not.toBeChecked();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("goes on from the newest save with Continue, and the game is the one that was saved", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));
    // Check that Continue releases the clock before the next morning's gazette can pause it again.
    await openPage(lantern, "pace=1");
    await page.getByTestId("opening-start").click();
    await lantern.waitForTick(150);
    await page.evaluate(() => window.__lantern.client.pause());
    const saved = await page.evaluate(() => window.__lantern.client.save("first round"));
    await expect(page.getByTestId("status")).toHaveText("paused");
    // The page is closed, and opened again: the opening page has a game to continue.
    await page.reload();
    await lantern.waitReady();
    await expect(page.getByTestId("opening-continue")).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByTestId("opening-continue-note")).toHaveText("");
    expect(await lantern.tick()).toBe(0);
    await page.getByTestId("opening-continue").click();
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__lantern.client.state.loaded?.id)).toBe(saved.id);
    expect(await page.evaluate(() => window.__lantern.client.state.loaded?.match)).toBe(true);
    // The world runs on from where it stood. A game that is loaded is let go, and no tutorial comes with it.
    await expect.poll(() => lantern.tick()).toBeGreaterThanOrEqual(saved.tick);
    await expect(page.getByTestId("tutorial-card")).toHaveCount(0);
    await expect(page.getByTestId("status")).toHaveText("running");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("continues a saved game from public build 554d871 and can save it again", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const status = page.getByTestId("status");
    // A browser save from the public build, with a recorded move and the core's original hashes.
    const legacy = validateReplay(JSON.parse(readFileSync(new URL("../support/bridge-save-554d871.json", import.meta.url), "utf8")));
    await page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));

    async function continueLatest(id: number, replay: Replay): Promise<void> {
      await page.reload();
      await lantern.waitReady();
      const button = page.getByTestId("opening-continue");
      await expect(button).toBeEnabled({ timeout: 30_000 });
      await page.evaluate(() => {
        const client = window.__lantern.client;
        const call = client.call.bind(client);
        client.call = <T>(op: CallOp): Promise<T> => {
          if (op.op !== "load") return call<T>(op);
          return new Promise<T>((resolve, reject) => {
            document.addEventListener("test-read-save", () => void call<T>(op).then(resolve, reject), { once: true });
          });
        };
      });
      await button.click();
      await expect(page.getByTestId("opening-continue-note")).toHaveText("Reading the save…");
      expect(await lantern.textsInBothLanguages("opening-continue-note")).toMatchObject({ en: "Reading the save…", zh: "正在读档……" });
      await expect(button).toBeDisabled();
      await expect(page.getByTestId("opening-start")).toBeDisabled();
      await expect(page.getByTestId("opening-gallery")).toBeDisabled();
      await page.evaluate(() => document.dispatchEvent(new Event("test-read-save")));
      await expect(page.getByTestId("opening")).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => window.__lantern.client.state.loaded)).toMatchObject({
        id,
        tick: replay.final.tick,
        hash: replay.final.hash,
        savedHash: replay.final.hash,
        match: true,
        hashesChecked: replay.hashes.length,
      });
    }

    await openPage(lantern);
    await page.getByTestId("opening-start").click();
    await expect(status).toHaveText("running");
    await page.evaluate(() => window.__lantern.client.pause());
    await expect(status).toHaveText("paused");
    const slot = await page.evaluate(() => window.__lantern.client.save("public build 554d871"));
    await writeSaved(lantern, slot.id, legacy);
    await continueLatest(slot.id, legacy);

    const intro = await page.evaluate(() => {
      const scene = window.__lantern.client.state.scene as { cast: Array<{ id: string; intro: { en: string } }> };
      return scene.cast.find((person) => person.id === "li_laotai")?.intro.en;
    });
    expect(intro).toBe("Mother of Li Da and Li Er, with the final say on family matters.");

    await lantern.waitForTick(legacy.final.tick + 1);
    await page.evaluate(() => window.__lantern.client.pause());
    await expect(status).toHaveText("paused");
    const savedAgain = await page.evaluate(() => window.__lantern.client.save("continued from the public build"));
    const continued = await readSaved(lantern, savedAgain.id);
    expect(continued.records.slice(0, legacy.records.length)).toEqual(legacy.records);
    expect(continued.hashes.slice(0, legacy.hashes.length)).toEqual(legacy.hashes);
    await continueLatest(savedAgain.id, continued);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("says in plain words, in both languages, that the newest save was made by another version of the game, and stays on the opening page", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));
    await openPage(lantern);
    await page.getByTestId("opening-start").click();
    await lantern.waitForTick(150);
    await page.evaluate(() => window.__lantern.client.pause());
    const saved = await page.evaluate(() => window.__lantern.client.save("first round"));
    // The save is of another version of the game: its core and its content are not this game's, and the hash it ends in cannot be reached.
    await tamper(lantern, saved.id, byAnotherVersion);
    await page.reload();
    await lantern.waitReady();
    await expect(page.getByTestId("opening-continue")).toBeEnabled({ timeout: 30_000 });
    const note = page.getByTestId("opening-continue-note");
    await expect(note).toHaveText("");
    await page.getByTestId("opening-continue").click();
    await expect(note).toHaveText("This save is from a different version. Select Start to play a new game.");
    await expect(note).toHaveAttribute("data-why", "version");
    // The page does not go in: it is the opening page still, with Start for a new game.
    await expect(page.getByTestId("opening")).toBeVisible();
    await expect(page.getByTestId("opening-start")).toBeEnabled();
    await page.getByTestId("opening").getByTestId("lang-zh").click();
    await expect(note).toHaveText("当前版本无法读取这份存档。点「开始」可另开一局。");
    expect(await page.evaluate(() => window.__lantern.client.state.loaded)).toBeNull();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a page that names its game in a test address has no opening", async ({ lantern }) => {
    const page = lantern.page;
    await lantern.open("scenario=m0&seed=5&pace=1", { menu: false });
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await lantern.waitForTick(5);
  });

  test("opens the gallery of recordings over itself, and comes back to the opening page", async ({ lantern }) => {
    const page = lantern.page;
    await openPage(lantern);
    await page.getByTestId("opening-gallery").click();
    await expect(page.getByTestId("gallery-layer")).toBeVisible();
    await expect(page.getByTestId("opening")).toBeVisible();
    await page.getByTestId("gallery-close").click();
    await expect(page.getByTestId("gallery-layer")).toHaveCount(0);
    await expect(page.getByTestId("opening")).toBeVisible();
    expect(await lantern.tick()).toBe(0);
  });
});

// A window that is smaller than the page is laid out for gets a notice in place of the game. The opening page is where it is shown.
test.describe("a window that is smaller than the page is laid out for", () => {
  const { width, height } = MIN_WINDOW;
  const WORDS = {
    en: { text: `Below ${width}×${height}, some controls may be out of view. Enlarge the window if you can.`, anyway: "Open anyway" },
    zh: { text: `窗口小于 ${width}×${height}，部分内容可能显示不全。建议放大窗口。`, anyway: "仍然打开" },
  } as const;

  async function openSmall(lantern: import("../support/fixtures.ts").LanternPage, size: { width: number; height: number }): Promise<void> {
    await lantern.page.setViewportSize(size);
    await lantern.page.goto(`${lantern.servers.app.origin}/?${OPENING}`);
    await lantern.waitReady();
    await expect(lantern.page.getByTestId("size-notice")).toBeVisible();
  }

  test("is told so on the opening page in both languages, with the size, in place of the game, and the button opens the game anyway", async ({ lantern }) => {
    const page = lantern.page;
    await openSmall(lantern, { width: width - 1, height: height + 200 });
    await expect(page.getByTestId("opening")).toBeVisible();
    // the words of the game are not there: no title card, no Start
    await expect(page.getByTestId("opening-start")).toHaveCount(0);
    await expect(page.getByTestId("opening-goal")).toHaveCount(0);
    await expect(page.getByTestId("size-notice-text")).toHaveText(WORDS.en.text);
    await expect(page.getByTestId("size-notice-open")).toHaveText(WORDS.en.anyway);
    expect(await fitsWidthOf(page)).toBe(true);
    await page.getByTestId("opening").getByTestId("lang-zh").click();
    await expect(page.getByTestId("size-notice-text")).toHaveText(WORDS.zh.text);
    await expect(page.getByTestId("size-notice-open")).toHaveText(WORDS.zh.anyway);
    expect(await fitsWidthOf(page)).toBe(true);
    // the notice is readable in both themes
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((choice) => document.documentElement.setAttribute("data-theme", choice), theme);
      expect(await contrast(page, '[data-testid="size-notice-text"]'), `${theme} words`).toBeGreaterThan(4.5);
    }
    // the button shows the game: the opening page as it is in a window of a size it is laid out for
    await page.getByTestId("size-notice-open").click();
    await expect(page.getByTestId("size-notice")).toHaveCount(0);
    await expect(page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
    await expect(page.getByTestId("opening-goal")).toBeVisible();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("is told in a window that is too short as well, and not in one of exactly the smallest size", async ({ lantern }) => {
    const page = lantern.page;
    await openSmall(lantern, { width: width + 300, height: height - 1 });
    await expect(page.getByTestId("size-notice-text")).toContainText(`${width}×${height}`);
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId("size-notice")).toHaveCount(0);
    await expect(page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
    expect(lantern.pageErrors).toEqual([]);
  });

  test("goes when the window is made larger, comes back when it is made small again, and stays away once the game was asked for", async ({ lantern }) => {
    const page = lantern.page;
    await openSmall(lantern, { width: width - 100, height: height - 100 });
    await page.setViewportSize({ width: width + 100, height: height + 100 });
    await expect(page.getByTestId("size-notice")).toHaveCount(0);
    await expect(page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
    await page.setViewportSize({ width: width - 100, height: height - 100 });
    await expect(page.getByTestId("size-notice")).toBeVisible();
    await page.getByTestId("size-notice-open").click();
    await page.setViewportSize({ width: width - 200, height: height - 200 });
    await expect(page.getByTestId("size-notice")).toHaveCount(0);
    await expect(page.getByTestId("opening-start")).toBeVisible();
    expect(lantern.pageErrors).toEqual([]);
  });

  test("does not come on a page that names its game in the address, which has no opening page", async ({ lantern }) => {
    await lantern.page.setViewportSize({ width: width - 200, height: height - 200 });
    await lantern.open("scenario=m0&seed=5&pace=1", { menu: false });
    await expect(lantern.page.getByTestId("size-notice")).toHaveCount(0);
    await expect(lantern.page.getByTestId("opening")).toHaveCount(0);
  });
});

/** Whether the page has no sideways scroll. */
const fitsWidthOf = (page: import("@playwright/test").Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe("Five days in the workshop", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 760 } });

  test("the single entry resumes the former preview, including an incorrect answer", async ({ lantern }) => {
    await openPage(lantern);
    const page = lantern.page;
    await page.evaluate(() => localStorage.setItem("lantern.lost-trial-1", JSON.stringify({
      stage: "accounts", lamp: true, night: "child", seen: ["horse"], selected: "cloth", asked: ["cloth"],
      quote: "cloth", firstVisit: "granny", granny: true, carpenter: true, alibi: "both",
    })));
    await page.getByTestId("opening-lost").click();
    await expect(page.getByTestId("days-doubt")).toBeVisible();
    await page.getByTestId("days-back").click();
    await page.getByTestId("days-afu").click();
    await expect(page.getByTestId("days-clear")).toContainText("木匠");
    await expect(page.getByTestId("days-clear")).not.toContainText("亲手");
    await page.getByTestId("days-close").click();
    await openPage(lantern);
    await page.getByTestId("opening-lost").click();
    await expect(page.getByTestId("five-days")).toHaveAttribute("data-stage", "challenge");
    expect(lantern.pageErrors).toEqual([]);
  });

  // Keep consecutive outcomes together so the second run checks what carries over from the first.
  for (const [name, first, firstRoute, paths, nextRoute] of [
    ["the room and riverbank searches", 0, "apprentice", ["room", "bank"], "clerk"],
    ["the store and loft searches", 2, "clerk", ["store", "loft"], "apprentice"],
    ["a spare and a missed deadline", 4, "apprentice", [null, null], null],
  ] as const) {
    test(`${name} leave the bridge clock untouched`, async ({ lantern }) => {
      test.setTimeout(300_000);
      const page = lantern.page;
      const find = (name: string) => page.getByTestId(name);
      const go = async (...ids: string[]) => {
        for (const id of ids) await find(`days-${id}`).click();
      };
      const panel = find("five-days");
      const picture = async (name: string, tag = "zh-light-1280x760") => {
        expect(await fitsWidthOf(page)).toBe(true);
        expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        if (!process.env.LANTERN_SHOTS_DIR) return;
        await steady(page);
        await page.screenshot({ path: `${process.env.LANTERN_SHOTS_DIR}/after-days-${name}-${tag}.png` });
      };
      const resume = async (stage: string, reload = false) => {
        await go("close");
        if (reload) await openPage(lantern);
        await find("opening-lost").click();
        await expect(panel).toHaveAttribute("data-stage", stage);
      };
      await openPage(lantern);
      await page.evaluate(route => localStorage.setItem("lantern.lost-five-1", JSON.stringify({ route, moves: [] })), firstRoute);
      const start = await page.evaluate(() => window.__lantern.client.state.simTick);
      await find("opening-lost").click();
      for (const [offset, where] of paths.entries()) {
        const i = first + offset;
        const both = i === 0;
        const spare = i === 4;
        const en = i === 5;
        if (offset) await go("again");
        if (en) {
          await go("close");
          await page.setViewportSize({ width: 1200, height: 600 });
          await find("opening").getByTestId("lang-en").click();
          await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
          await find("opening-lost").click();
        }
        await go("wood", "bamboo");
        if (both) await picture("afternoon");
        if (both) await go("reserve");
        if (i === 1) await go("register");
        if (i === 2) await go("arrange");
        await go("delivery", "light");
        const fringe = find("lost-fringe");
        const position = () => fringe.evaluate(n => n.getBoundingClientRect().top - n.closest("svg")!.getBoundingClientRect().top);
        const long = await position();
        await find("lost-lamp").press("Enter");
        await go("closing");
        expect(await position()).toBeLessThan(long);
        await expect(find("lost-hit-horse")).toBeVisible();
        await find("lost-hit-horse").click();
        if (both) await picture("bench");
        if (both) await resume("closing", true);
        await go("lock");
        await expect(find("days-watch")).toHaveCount(0);
        if (both) await resume("locked");
        await go("gong");
        await expect(find("days-clock")).toHaveText("23:00");
        await expect(find("days-discovery")).toHaveCount(0);
        if (both) {
          await resume("bell", true);
          await picture("bell");
        }
        await go("dawn");
        if (both) await resume("empty");
        await go("inspect", "cloth", "ask", "quote-lamp");
        await expect(find("days-doubt")).toBeVisible();
        await go("back");
        await expect(find("days-quote-cloth")).toContainText(en ? /carpenter/i : "木匠");
        await go("quote-cloth", "visit");
        await go(...(i % 2 ? ["carpenter", "granny"] : ["granny", "carpenter"]));
        if (both) await picture("alibis");
        const right = ["shitou", "afu", "both", "both"][i % 4]!;
        await go(right === "both" ? "shitou" : "both");
        await expect(find("days-doubt")).toBeVisible();
        await go("back", right, spare ? "defer" : "clear", i === 1 ? "decline" : "promise");
        if (both || spare) await go("stock", "order");
        if (both) await go("hands");
        if (i === 2) await go("tea");
        await go("watch");
        if (both) {
          await picture("watch");
          await go("bank");
          await expect(find("days-clock")).toHaveText("17:30");
          await resume("work");
        }
        if (where) {
          await go(where);
          await expect(panel.getByTestId("days-discovery").first()).not.toContainText(/23:(20|40)/);
        }
        await go("answer");
        if (where) {
          if (both) await picture("timing");
          await go(i === 3 ? "forty" : "twenty");
          if (both) await resume("timing", true);
          await expect(find("days-notes")).not.toContainText(/23:(20|40)/);
          await go("back", i === 3 ? "twenty" : "forty");
          await expect(panel.getByTestId("days-discovery").first()).toContainText(i === 3 ? "23:20" : "23:40");
          await picture(where);
        }
        if (en) await picture("reply", "en-dark-1200x600");
        await go("identify");
        await expect(find("days-report")).toHaveCount(0);
        await go("back", "report");
        if (spare) await picture("conflict");
        if (both || spare) await go("finish");
        if (both) await go("honour");
        if (spare) {
          await expect(find("days-honour")).toBeDisabled();
          await expect(find("days-honour")).toContainText("13:00 办完，比 12:00 晚60分钟");
        }
        if (both) {
          await page.evaluate(() => {
            const contexts: AudioContext[] = [];
            Object.assign(window, { contexts, AudioContext: class extends AudioContext {
              constructor(options?: AudioContextOptions) { super(options); contexts.push(this); }
            } });
          });
        }
        await go("parade");
        const sounds = () => page.evaluate(() => (window as Window & { contexts?: AudioContext[] }).contexts?.map(c => c.state));
        if (both) {
          await expect.poll(sounds).toHaveLength(1);
          await find("case-sound").uncheck();
          await expect.poll(sounds).toEqual(["closed"]);
          await resume("ending");
          await expect(find("case-sound")).not.toBeChecked();
        }
        if (i === 1) {
          expect(await sounds()).toEqual(["closed"]);
          await find("case-sound").check();
        }
        await expect(find("days-outcome")).toContainText(both ? "两对" : where ? "顺着河岸" : spare ? "新灯" : "small lights");
        if (both) await picture("pair");
        if (spare) await picture("spare");
        if (en) await picture("empty", "en-dark-1200x600");
      }
      if (nextRoute) {
        await go("again");
        await expect(panel).toHaveAttribute("data-stage", "materials");
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lantern.lost-five-1")!).route)).toBe(nextRoute);
      }
      await go("close");
      expect(await page.evaluate(() => window.__lantern.client.state.simTick)).toBe(start);
      expect(lantern.pageErrors).toEqual([]);
    });
  }
});

test.describe("The Stranger", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 760 } });

  test("questions the guest on three different grounds, or waits until the boat has left", async ({ lantern }) => {
    test.setTimeout(300_000);
    const page = lantern.page;
    const open = page.getByTestId("opening-stranger");
    const find = (id: string) => page.getByTestId(`stranger-${id}`);
    const stage = (name: string) => expect(find("case")).toHaveAttribute("data-stage", name);
    const go = async (...ids: string[]) => {
      for (const id of ids) await find(id).click();
    };
    const picture = async (name: string, tag = "zh-light-1280x760") => {
      expect(await fitsWidthOf(page)).toBe(true);
      expect(await find("case").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (!process.env.LANTERN_SHOTS_DIR) return;
      await steady(page);
      await page.screenshot({ path: `${process.env.LANTERN_SHOTS_DIR}/after-stranger-${name}-${tag}.png` });
    };
    await openPage(lantern);
    await page.evaluate(() => localStorage.setItem("lantern.stranger-1", JSON.stringify({ route: "swindler", moves: [] })));
    await open.click();
    await stage("lamp");
    await find("hit-paper").press("Enter");
    await picture("sample");
    await go("deposit", "rumour");
    await expect(find("doubt")).toBeVisible();
    await go("back", "paid", "pedlar");
    await stage("compare");
    await picture("tea");
    await go("echo");
    await expect(find("doubt")).toBeVisible();
    await go("back", "added", "zhou", "next", "guest", "next");
    await expect(find("boat")).toBeEnabled();
    await go("craft", "next");
    await expect(find("boat")).toBeDisabled();
    await expect(find("case")).toContainText("已来不及查完船簿");
    await go("rewind", "pedlar", "added", "boat", "next", "zhou", "next");
    await stage("notes");
    await expect(find("cite-mass")).toBeVisible();
    await expect(find("cite-paste")).toHaveCount(0);
    await go("cite-claim", "ask");
    await expect(find("doubt")).toBeVisible();
    await go("close");
    await openPage(lantern);
    await open.click();
    await expect(find("doubt")).toBeVisible();
    await go("back");
    await expect(find("cite-claim")).toHaveAttribute("aria-pressed", "true");
    await go("cite-claim", "cite-mass", "ask");
    await stage("question");
    await go("debt");
    await expect(find("doubt")).toBeVisible();
    await picture("doubt");
    await go("back", "passage");
    await expect(find("doubt")).toBeVisible();
    await go("back", "cite-ticket", "ask", "passage");
    await expect(find("terms")).toBeVisible();
    await stage("reply");
    await picture("passage");
    await go("terms");
    await expect(find("outcome")).toContainText("集上的价钱");
    await go("rewind", "pedlar", "added", "boat", "next", "zhou", "next");
    await go("cite-deposit", "cite-ticket", "ask", "passage");
    await expect(find("terms")).toHaveCount(0);
    await go("refund");
    await expect(find("outcome")).toContainText("定金");

    // Both guests can make a lantern. Without the peddler, a second note tells them apart.
    for (const [visit, clue, question, result] of [["zhou", "walkout", "price", "云锦灯坊"], ["guest", "slip", "debt", "欠条"]] as const) {
      await go("again", "hit-rib", "deposit", "paid", "survey", "craft", "next", visit, "next");
      await stage("notes");
      await expect(find("case").locator('[data-testid="stranger-cite-mark"], [data-testid="stranger-cite-seen"]')).toHaveCount(0);
      await go("cite-craft", "ask");
      await expect(find("doubt")).toBeVisible();
      await go("back", `cite-${clue}`);
      await picture(question);
      await go("ask", question, "hire");
      await stage("ending");
      await expect(find("outcome")).toContainText(result);
    }

    await go("again", "close");
    await page.setViewportSize({ width: 1200, height: 600 });
    await page.getByTestId("opening").getByTestId("lang-en").click();
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await open.click();
    await go("hit-knot", "deposit", "paid", "survey", "zhou", "next", "boat", "next", "wait");
    await expect(find("outcome")).toContainText(/boat/i);
    const reflection = find("case").locator(".water-glint").first();
    await expect(reflection).toHaveCSS("animation-name", "lantern-reflection");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(reflection).toHaveCSS("animation-name", "none");
    await picture("boat", "en-dark-1200x600");
    await go("close");
    expect(await lantern.tick()).toBe(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});
