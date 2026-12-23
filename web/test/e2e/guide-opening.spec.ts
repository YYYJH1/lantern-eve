import { readFileSync } from "node:fs";
import { steady } from "../support/steady.ts";
import { MIN_WINDOW } from "../../src/page/ui/window.ts";
import type { CallOp, Replay } from "../../src/shared/protocol.ts";
import { validateReplay } from "../../src/shared/replay.ts";
import { covered } from "../support/apart.ts";
import { expect, test } from "../support/fixtures.ts";
import { contrast } from "../support/slice.ts";
import { byAnotherVersion, readSaved, tamper, writeSaved } from "../support/stored-saves.ts";

// The opening page is the first thing a player sees. These tests open the test build with no game named in the address, which is
// how the real page opens, and the game behind the page is the slice that the core names.
test.use({ map: true });

const OPENING = "pace=60";

/** What is read and what is pressed on the paper of a small story. The phrase that turns a paper lies over its foot, as it does in the ledger. */
const WORDS = ":is(h1, h2, h3, p, li, dt, dd, label, summary, a, button):not(.turn *)";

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
    // The note says which save Continue picks up.
    await expect(page.getByTestId("opening-continue-note")).toHaveText(/^Continue from first round, Day 1 \d\d:\d\d$/);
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

  test("continues a saved game with model requests in it, stored as a file, and can save it again", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const status = page.getByTestId("status");
    // A save of this version, made by playing a build with test/support/make-save.ts, with the hashes of the game it was made in.
    const stored = validateReplay(JSON.parse(readFileSync(new URL("../support/bridge-save-this-version.json", import.meta.url), "utf8")));
    expect(stored.records.filter((record) => record[2] === "model_result").length).toBeGreaterThan(0);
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
    const slot = await page.evaluate(() => window.__lantern.client.save("stored as a file"));
    await writeSaved(lantern, slot.id, stored);
    await continueLatest(slot.id, stored);

    await lantern.waitForTick(stored.final.tick + 1);
    await page.evaluate(() => window.__lantern.client.pause());
    await expect(status).toHaveText("paused");
    const savedAgain = await page.evaluate(() => window.__lantern.client.save("continued from the file"));
    const continued = await readSaved(lantern, savedAgain.id);
    expect(continued.records.slice(0, stored.records.length)).toEqual(stored.records);
    expect(continued.hashes.slice(0, stored.hashes.length)).toEqual(stored.hashes);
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
    await expect(note).toHaveText(/^Continue from first round, Day 1 \d\d:\d\d$/);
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
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 720 } });

  /** What a test does with the case book. */
  function book(lantern: import("../support/fixtures.ts").LanternPage) {
    const page = lantern.page;
    const find = (name: string) => page.getByTestId(name);
    const panel = find("five-days");
    const story = panel.locator(".lost-story");
    const go = async (...ids: string[]) => {
      for (const id of ids) await find(`days-${id}`).click();
    };
    const picture = async (name: string, tag = "zh-light-1280x720") => {
      expect(await fitsWidthOf(page)).toBe(true);
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await covered(panel.locator(WORDS)), name).toEqual([]);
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
    const kept = (name = "lost-five-2") => page.evaluate(key => localStorage.getItem(`lantern.${key}`), name);
    const keep = (name: string, value: unknown) =>
      page.evaluate(([key, text]) => localStorage.setItem(`lantern.${key}`, text!), [name, JSON.stringify(value)]);
    const tick = () => page.evaluate(() => window.__lantern.client.state.simTick);
    /** From here on every sound device that is opened is kept, so that the test can see it closed again. */
    const listen = () => page.evaluate(() => {
      const contexts: AudioContext[] = [];
      Object.assign(window, { contexts, AudioContext: class extends AudioContext {
        constructor(options?: AudioContextOptions) { super(options); contexts.push(this); }
      } });
    });
    const sounds = () => page.evaluate(() => (window as Window & { contexts?: AudioContext[] }).contexts?.map(c => c.state));
    /** The first day and the second, up to the locking of the door. */
    const evening = async (...errand: string[]) => {
      await go("wood", "bamboo", ...errand, "delivery", "light");
      await find("lost-lamp").press("Enter");
      await go("closing");
    };
    return { page, find, panel, story, go, picture, resume, kept, keep, tick, listen, sounds, evening };
  }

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
    // Under the new name it is still a game of the first edition.
    expect(await page.evaluate(() => localStorage.getItem("lantern.lost-five-2"))).not.toContain("version");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a game of the first edition goes on under its own rules to the end, and the next is of the second", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { find, panel, go, resume, kept, keep, tick } = book(lantern);
    await openPage(lantern);
    const moves = ["wood", "bamboo", "reserve", "delivery", "light", "examine", "closing", "tassel", "lock", "gong", "dawn", "inspect",
      "tassel", "quote-tassel", "visit", "granny", "carpenter", "both", "clear", "promise", "watch"];
    await keep("lost-five-1", { route: "maker", moves });
    const start = await tick();
    await find("opening-lost").click();
    await expect(panel).toHaveAttribute("data-stage", "work");
    await expect(find("days-clock")).toHaveText("16:00");
    await go("loft");
    await expect(find("days-discovery")).toHaveCount(1);
    await resume("work", true);
    await go("answer");
    await expect(panel).toHaveAttribute("data-stage", "timing");
    await go("forty");
    await resume("timing", true);
    await expect(find("days-notes")).not.toContainText(/23:(20|40)/);
    await go("back", "twenty");
    await expect(find("days-discovery").first()).toContainText("23:20");
    await go("report", "honour", "parade");
    await expect(find("days-outcome")).toContainText("顺着河岸");
    await expect(find("days-after")).toHaveCount(0);
    await expect(panel.locator(".days-fin")).toContainText("完");
    await expect(panel).toContainText("再过一回");
    expect(await kept("lost-five-1")).toBe(JSON.stringify({ route: "maker", moves }));
    expect(await kept()).not.toContain("version");
    await go("again");
    await expect(panel).toHaveAttribute("data-stage", "materials");
    expect(JSON.parse((await kept())!)).toEqual({ version: 2, route: "apprentice", moves: [] });
    await go("close");
    expect(await tick()).toBe(start);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the room and the riverbank: every stage resumes, and whoever hid the lantern is brought to tell", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { page, find, panel, story, go, picture, resume, kept, keep, tick, listen, sounds, evening } = book(lantern);
    await openPage(lantern);
    await keep("lost-five-2", { version: 2, route: "apprentice", moves: [] });
    const start = await tick();
    await find("opening-lost").click();
    await expect(panel).toContainText("今年灯会的总管");
    await resume("materials");
    await picture("first");
    await go("wood");
    await expect(panel).not.toContainText("今年灯会的总管");
    await go("bamboo");
    await picture("afternoon");
    await go("reserve", "delivery");
    await resume("delivered");
    await go("light");
    const fringe = find("lost-fringe");
    const position = () => fringe.evaluate(n => n.getBoundingClientRect().top - n.closest("svg")!.getBoundingClientRect().top);
    const long = await position();
    await find("lost-lamp").press("Enter");
    await resume("lighting");
    await go("closing");
    expect(await position()).toBeLessThan(long);
    await expect(find("lost-hit-horse")).toBeVisible();
    await find("lost-hit-horse").click();
    // Looking at the lit lantern again is no move.
    const before = await kept();
    await find("lost-lit-lamp").click();
    await expect(story).toContainText("换了根短的");
    expect(await kept()).toBe(before);
    await find("lost-hit-horse").click();
    await expect(story).not.toContainText("换了根短的");
    await picture("bench");
    await resume("closing", true);
    await go("lock");
    await expect(find("days-stall")).toBeVisible();
    await picture("night");
    await resume("locked");
    await go("gong");
    await expect(find("days-clock")).toHaveText("23:00");
    await expect(story).toContainText("午后一点");
    await resume("bell", true);
    await picture("bell");
    await go("dawn");
    await resume("empty");
    await go("inspect", "cloth", "ask", "quote-lamp");
    await expect(find("days-doubt")).toBeVisible();
    await go("back");
    await expect(find("days-quote-cloth")).toContainText("木匠");
    await resume("morning");
    await go("quote-cloth");
    await expect(story).toContainText("另外那几样");
    await go("visit");
    await expect(find("days-carpenter")).toContainText("10:00 至 11:30");
    await go("carpenter");
    await expect(story).toContainText("虚掩");
    await resume("visits");
    await go("granny");
    await picture("alibis");
    await go("both");
    await expect(find("days-doubt")).toBeVisible();
    await go("back", "shitou");
    await resume("challenge");
    await go("clear");
    await resume("offer", true);
    await go("promise");
    const rules = panel.locator(".days-rules");
    await expect(rules).toContainText("午后一点");
    await expect(rules).toContainText("帮着扎灯骨");
    await go("stock", "order");
    await expect(rules).toContainText("帮着扎灯骨");
    await picture("work");
    await go("hands");
    await expect(rules).not.toContainText("帮着扎灯骨");
    await go("watch");
    await expect(find("days-tea")).toBeVisible();
    await resume("work");
    await picture("watch");
    await go("bank");
    await expect(find("days-clock")).toHaveText("16:30");
    await go("room");
    await expect(panel).toHaveAttribute("data-stage", "confront");
    await expect(find("days-find")).toContainText("学徒房");
    await expect(find("days-answer-line")).toContainText("木匠");
    await picture("room");
    await resume("confront", true);
    await go("press-lamp");
    await expect(page.locator("#days-title")).toBeFocused();
    await expect(find("days-answer-line")).toContainText("相干");
    await expect(story).toContainText("一刻钟过去了");
    await expect(find("days-tried")).toHaveCount(1);
    await expect(find("days-press-lamp")).toHaveCount(0);
    await expect(find("days-hint")).toHaveCount(0);
    await picture("miss");
    await go("press-cloth");
    await expect(find("days-hint")).toBeVisible();
    await expect(find("days-clock")).toHaveText("18:30");
    await picture("hint");
    await go("press-watch");
    await expect(find("days-answer-line")).toContainText("趁我睡熟");
    await picture("first-right");
    await resume("confront");
    await listen();
    await go("press-carpenter");
    await expect(panel).toHaveAttribute("data-stage", "work");
    await expect(find("days-answer-line")).toContainText("是我抱回来的");
    await expect.poll(sounds).toHaveLength(1);
    await expect(find("days-press")).toHaveCount(0);
    await expect(find("days-open")).toHaveCount(0);
    await picture("confession");
    await go("answer");
    await expect(find("days-own")).toContainText("阿福");
    await expect(find("days-identify")).toHaveCount(0);
    await resume("reply");
    await picture("reply");
    await go("own");
    await expect(story).toContainText("自己把事情说了");
    await resume("morning5");
    await go("finish", "honour", "parade");
    await expect.poll(sounds).toHaveLength(2);
    await find("case-sound").uncheck();
    await expect.poll(sounds).toEqual(["closed", "closed"]);
    await resume("ending");
    await expect(find("case-sound")).not.toBeChecked();
    await expect(find("days-outcome")).toContainText("两对");
    await expect(find("days-after")).toContainText("认了错");
    await expect(panel).toContainText("再过一回");
    await picture("end-room");

    // The next story, with the third watch spent in the teahouse.
    await go("again");
    await expect(panel).toHaveAttribute("data-stage", "materials");
    expect(JSON.parse((await kept())!)).toEqual({ version: 2, route: "child", moves: [] });
    await evening("register");
    await go("lock", "stall");
    await expect(panel.locator(".stranger-lamp")).toBeVisible();
    await expect(story).toContainText("添了一回水");
    await picture("teahouse");
    await resume("bell");
    await go("dawn", "inspect", "horse", "ask", "quote-horse", "visit", "granny", "carpenter", "afu", "clear", "decline");
    await expect(find("days-watch")).toContainText("15:00 至 16:00");
    await go("watch", "bank");
    await expect(panel).toHaveAttribute("data-stage", "confront");
    await picture("bank");
    await go("press-granny");
    await expect(find("days-answer-line")).toContainText("起来了一下");
    await go("press-watch");
    await expect(find("days-answer-line")).toContainText("竹马");
    await go("answer", "report");
    await expect(story).toContainText("你替石头说的");
    await go("parade");
    expect(await sounds()).toEqual(["closed", "closed"]);
    await find("case-sound").check();
    await expect(find("days-outcome")).toContainText("顺着河岸");
    await expect(find("days-after")).toContainText("赔了不是");
    await picture("end-bank");
    await go("close");
    expect(await tick()).toBe(start);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the storehouse and the loft: what is left open in the evening is finished in the morning", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { find, panel, story, go, picture, resume, kept, keep, tick, evening } = book(lantern);
    await openPage(lantern);
    await keep("lost-five-2", { version: 2, route: "clerk", moves: [] });
    const start = await tick();
    await find("opening-lost").click();
    await evening();
    await go("lock", "gong", "dawn", "inspect", "tassel", "ask", "quote-tassel", "visit", "granny", "carpenter", "both", "clear", "promise");
    await go("watch", "store");
    await expect(find("days-find")).toContainText("杉木");
    await expect(find("days-press-tea")).toHaveCount(0);
    await picture("store");
    await go("press-watch", "leave");
    await expect(find("days-open")).toBeVisible();
    await expect(find("days-press")).toContainText("还没走");
    await picture("left");
    // Straight back: neither move is kept.
    const left = JSON.parse((await kept())!) as { moves: string[] };
    await go("press");
    await expect(panel).toHaveAttribute("data-stage", "confront");
    expect(JSON.parse((await kept())!)).toEqual({ ...left, moves: left.moves.slice(0, -1) });
    await go("leave", "answer");
    await expect(find("days-report")).toContainText("还没问清");
    await expect(find("days-own")).toHaveCount(0);
    await resume("reply", true);
    await picture("reply-open");
    await go("identify", "back", "report");
    await expect(story).toContainText("还等着听");
    await resume("morning5", true);
    await picture("morning-open");
    await go("tea", "press");
    await expect(find("days-clock")).toHaveText("11:30");
    await go("press-tea");
    await expect(panel).toHaveAttribute("data-stage", "morning5");
    await expect(story).toContainText("是小的搬来的");
    await expect(story).toContainText("正午交灯的时候，自己跟街坊讲");
    await expect(find("days-honour")).toBeDisabled();
    await picture("late-confession");
    await go("parade");
    await expect(find("days-after")).toContainText("照看蜡烛");
    await expect(story).toContainText("怪不得");
    await picture("end-store");

    // The loft, where the evening runs out.
    await go("again");
    await evening();
    await go("lock", "stall", "dawn", "inspect", "cloth", "ask", "quote-cloth", "visit", "carpenter", "granny", "both", "defer", "decline");
    await go("stock", "order", "hands", "watch", "loft");
    await expect(find("days-clock")).toHaveText("18:30");
    await picture("loft");
    await go("press-tea", "press-carpenter", "press-granny");
    await expect(panel).toHaveAttribute("data-stage", "reply");
    await expect(find("days-clock")).toHaveText("19:00");
    await expect(story).toContainText("只能明早再问");
    await resume("reply");
    await picture("reply-late");
    await go("report", "press", "press-lamp", "press-watch");
    await expect(story).toContainText("摔裂");
    await go("finish", "parade");
    await expect(find("days-outcome")).toContainText("两对");
    await expect(find("days-after")).toContainText("没人怪师傅");
    await go("close");
    expect(await tick()).toBe(start);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a spare and a missed deadline leave the bridge clock untouched", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { page, find, panel, story, go, picture, keep, tick, evening } = book(lantern);
    await openPage(lantern);
    await keep("lost-five-2", { version: 2, route: "apprentice", moves: [] });
    const start = await tick();
    await find("opening-lost").click();
    await evening();
    await go("lock", "gong", "dawn", "inspect", "cloth", "ask", "quote-cloth", "visit", "granny", "carpenter", "shitou", "defer", "promise");
    await go("stock", "order", "watch", "answer");
    await expect(find("days-report")).toContainText("另扎一盏");
    await go("identify");
    await expect(find("days-report")).toHaveCount(0);
    await go("back", "report");
    await picture("conflict");
    await go("finish");
    await expect(find("days-honour")).toBeDisabled();
    await expect(find("days-honour")).toContainText("13:00 办完，比 12:00 晚60分钟");
    await go("parade");
    await expect(find("days-outcome")).toContainText("新灯");
    await expect(find("days-after")).toHaveCount(0);
    await picture("spare");

    // English, dark, in the smallest window.
    await go("again", "close");
    await page.setViewportSize({ width: 1200, height: 600 });
    await find("opening").getByTestId("lang-en").click();
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await find("opening-lost").click();
    await expect(story).toBeVisible();
    await expect(panel).toContainText("festival manager");
    await picture("first", "en-dark-1200x600");
    await evening();
    await go("lock", "gong", "dawn", "inspect", "cloth", "ask", "quote-cloth", "visit", "granny", "carpenter", "afu", "clear", "promise");
    await picture("work", "en-dark-1200x600");
    await go("watch", "answer");
    await picture("reply", "en-dark-1200x600");
    await go("report", "parade");
    await expect(find("days-outcome")).toContainText("small lights");
    await picture("empty", "en-dark-1200x600");
    await go("close");
    expect(await tick()).toBe(start);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the errands and the questions fit the smallest window in both languages, and say when there is more below", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { page, find, panel, story, go, picture, keep, tick } = book(lantern);
    const morning = (night: "gong" | "stall") => ["wood", "bamboo", "delivery", "light", "examine", "closing", "lock", night, "dawn",
      "inspect", "cloth", "ask", "horse", "ask", "tassel", "ask", "quote-tassel", "visit", "granny", "carpenter", "both", "clear", "promise"];
    const speak = async (lang: "zh" | "en") => {
      await go("close");
      await find("opening").getByTestId(`lang-${lang}`).click();
      await find("opening-lost").click();
    };
    await openPage(lantern);
    const start = await tick();
    await page.setViewportSize({ width: 1200, height: 600 });
    // The errands of the fourth day, after each way of spending the third watch.
    for (const night of ["gong", "stall"] as const) {
      await keep("lost-five-2", { version: 2, route: "clerk", moves: morning(night) });
      await find("opening-lost").click();
      for (const lang of ["zh", "en"] as const) {
        if (lang === "en") await speak("en");
        await expect(panel).toHaveAttribute("data-stage", "work");
        await picture(`errands-${night}`, `${lang}-light-1200x600`);
        if (lang === "en") await speak("zh");
      }
      await go("close");
    }
    // Everything that can be written down has been, so the notebook is as long as it gets.
    await keep("lost-five-2", { version: 2, route: "clerk", moves: [...morning("gong"), "tea", "watch", "store"] });
    await find("opening-lost").click();
    const records = panel.locator('[data-testid^="days-press-"]');
    await expect(records).toHaveCount(10);
    for (const lang of ["zh", "en"] as const) {
      if (lang === "en") await speak("en");
      const tag = `${lang}-light-1200x600`;
      await expect(panel).toHaveAttribute("data-stage", "confront");
      await picture("confront", tag);
      await expect(find("days-turn")).toBeVisible();
      // Not a click of the driver, which may scroll the paper to bring the phrase into view, and the phrase is gone at the foot of the paper.
      await find("days-turn").getByRole("button").dispatchEvent("click");
      await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await picture("confront-turned", tag);
    }
    await go("press-lamp", "press-lock");
    await expect(find("days-hint")).toBeVisible();
    await picture("confront-hint", "en-light-1200x600");
    await speak("zh");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(story).toBeVisible();
    await picture("confront", "zh-light-1440x900");
    await go("close");
    expect(await tick()).toBe(start);
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("The Stranger", () => {
  test.use({ locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 720 } });

  /** The story as it stands on the page, and the ways to act on it. */
  function story(lantern: import("../support/fixtures.ts").LanternPage) {
    const page = lantern.page;
    const open = page.getByTestId("opening-stranger");
    const find = (id: string) => page.getByTestId(`stranger-${id}`);
    const stage = (name: string) => expect(find("case")).toHaveAttribute("data-stage", name);
    const go = async (...ids: string[]) => {
      for (const id of ids) await find(id).click();
    };
    const picture = async (name: string, tag = "zh-light-1280x720") => {
      expect(await fitsWidthOf(page)).toBe(true);
      expect(await find("case").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await covered(find("case").locator(WORDS)), name).toEqual([]);
      if (!process.env.LANTERN_SHOTS_DIR) return;
      await page.mouse.move(2, 2);
      await steady(page);
      await page.screenshot({ path: `${process.env.LANTERN_SHOTS_DIR}/after-stranger-${name}-${tag}.png` });
    };
    /** Whether the whole of it is above the phrase that turns its page, or above the foot of the page where there is none. */
    const clear = (part: import("@playwright/test").Locator) => part.evaluate(el => {
      const leaf = el.closest(".stranger-leaf")!;
      const phrase = leaf.querySelector(":scope > .turn > .turn-bar");
      const foot = phrase ? phrase.getBoundingClientRect().top : leaf.getBoundingClientRect().bottom;
      return el.getBoundingClientRect().bottom <= foot + 1;
    });
    /** Puts the page on which it stands back at its head. */
    const head = (id: string) => find(id).evaluate(el => {
      el.closest(".stranger-leaf")!.scrollTop = 0;
    });
    /** Presses the phrase at the foot of the steps where it stands, as a hand does (a scroll to bring it into view would turn the page), and waits for the page to come to rest. */
    const turnSteps = async () => {
      const phrase = (await find("turn-story").locator("button").boundingBox())!;
      const at = () => find("rewind").evaluate(el => el.closest(".stranger-leaf")!.scrollTop);
      const from = await at();
      await page.mouse.click(phrase.x + phrase.width / 2, phrase.y + phrase.height / 2);
      await expect.poll(at).toBeGreaterThan(from);
      let last = -1;
      await expect.poll(async () => {
        const now = await at();
        const rest = now === last;
        last = now;
        return rest;
      }).toBe(true);
    };
    const keep = (name: string, value: string) => page.evaluate(([n, v]) => localStorage.setItem(n!, v!), [name, value]);
    const kept = (name: string) => page.evaluate(n => localStorage.getItem(n), name);
    const reopen = async () => {
      await go("close");
      await openPage(lantern);
      await open.click();
    };
    /** Puts the case away, has the opening page speak the other language, and takes the case up again. */
    const speak = async (lang: "zh" | "en") => {
      await go("close");
      await page.getByTestId("opening").getByTestId(`lang-${lang}`).click();
      await open.click();
    };
    return { page, open, find, stage, go, picture, clear, head, turnSteps, keep, kept, reopen, speak };
  }

  test("asks a question first and then backs it with two notes, whichever of the three has come", async ({ lantern }) => {
    test.setTimeout(300_000);
    const { page, open, find, stage, go, picture, clear, head, turnSteps, keep, kept, reopen, speak } = story(lantern);
    await openPage(lantern);
    await keep("lantern.stranger-2", JSON.stringify({ version: 3, route: "swindler", moves: [] }));
    await open.click();
    await stage("lamp");
    await find("hit-paper").press("Enter");
    await go("knot");
    await picture("sample");
    await go("deposit", "rumour");
    await expect(find("doubt")).toBeVisible();
    await go("back", "paid");
    await expect(find("case")).toContainText("心里都没底");
    await picture("day3");
    await go("pedlar");
    await stage("compare");
    await go("echo");
    await expect(find("doubt")).toBeVisible();
    await go("back", "added");
    await stage("visits");
    await expect(find("hint-guest")).toContainText("第五日是最后一次");
    await expect(find("hint-boat")).toContainText("13:20");
    await picture("day4");
    await go("guest");
    await stage("supper");
    await expect(find("clock")).toHaveText("18:00");
    await picture("supper");
    await go("supper-name");
    await expect(find("case")).toContainText("坊里师傅多");
    await expect(find("clock")).toHaveText("18:45");
    await go("next", "zhou", "next");

    // The sixth day: the newest note heads the notebook, and none is taken before there is a question.
    await stage("notes");
    await expect(find("clock")).toHaveText("12:15");
    await expect(find("case")).toContainText("去客栈问清楚");
    const journal = find("case").locator(".stranger-journal");
    await expect(journal.locator("p").first()).toContainText("一并算");
    await expect(journal.locator("button")).toHaveCount(0);
    await expect(find("ask")).toBeDisabled();
    await picture("day6");
    await find("query-handover").check();
    await expect(journal.locator("button")).toHaveCount(8);
    await picture("question");
    // A note that says nothing about the question is turned away with the reason, and costs nothing.
    await go("cite-paper");
    await expect(find("say")).toContainText("灯上的样子");
    await expect(find("cite-paper")).toHaveClass("refused");
    await expect(find("cite-paper")).toHaveAttribute("aria-pressed", "false");
    await expect(find("clock")).toHaveText("12:15");
    await picture("aside");
    await go("cite-claim");
    await expect(find("say")).toContainText("自己报的来历");
    await go("cite-deposit", "cite-nod");
    await expect(find("say")).toBeEmpty();
    await expect.poll(() => clear(find("ask"))).toBe(true);
    await expect(find("slot-1")).toContainText("第六日");
    await expect(find("slot-2")).toContainText("一并算");
    // Two notes that do not hold together cost a quarter of an hour. The words have their place: nothing below moves.
    const below = () => find("ask").evaluate(el => el.getBoundingClientRect().top + el.closest(".stranger-leaf")!.scrollTop);
    const before = await below();
    await go("ask");
    await expect(find("say")).toContainText("一刻钟");
    await expect(find("say")).toContainText("打算交");
    await expect.poll(() => clear(find("say").locator("p").last())).toBe(true);
    expect(await below()).toBe(before);
    await expect(find("clock")).toHaveText("12:30");
    await expect(find("cite-nod")).toHaveAttribute("aria-pressed", "true");
    await picture("failed");

    // At the least size the two steps are longer than their page, which says so at its foot and turns by itself. The head stays. So it is in English.
    await page.setViewportSize({ width: 1200, height: 600 });
    await head("ask");
    await expect(find("turn-story")).toBeVisible();
    await picture("failed", "zh-light-1200x600");
    await page.setViewportSize({ width: 1440, height: 900 });
    await head("ask");
    await picture("failed", "zh-light-1440x900");
    await page.setViewportSize({ width: 1200, height: 600 });
    // A pair taken again in so small a window: the page brings the way to the inn into view.
    await head("ask");
    await go("cite-nod", "cite-nod");
    await expect.poll(() => clear(find("ask"))).toBe(true);
    await picture("ready", "zh-light-1200x600");
    await speak("en");
    // The reason for turning a note away would lie below the foot of so small a window: the page brings it up.
    await go("cite-claim");
    await expect.poll(() => clear(find("say").locator("p").last())).toBe(true);
    await picture("aside", "en-light-1200x600");
    await turnSteps();
    await go("ask");
    await expect(find("say")).toContainText("quarter of an hour");
    await expect.poll(() => clear(find("say").locator("p").last())).toBe(true);
    await expect(find("rewind")).toBeInViewport();
    await expect(find("clock")).toBeInViewport();
    await picture("failed", "en-light-1200x600");
    await speak("zh");
    await page.setViewportSize({ width: 1280, height: 720 });

    // A third note takes the older one's place, and three quarters of an hour are enough to lose the boatman.
    await expect(find("clock")).toHaveText("12:45");
    await go("cite-mass");
    await expect(find("slot-1")).toContainText("一并算");
    await expect(find("slot-2")).toContainText("成串挂着卖");
    await go("ask");
    await expect(find("clock")).toHaveText("13:00");
    await expect(find("boat")).toBeDisabled();
    await expect(find("case")).toContainText("已来不及查完船簿");
    // The page after a reload is the page before it.
    await reopen();
    await stage("notes");
    await expect(find("clock")).toHaveText("13:00");
    await expect(find("query-handover")).toBeChecked();
    await expect(find("cite-mass")).toHaveAttribute("aria-pressed", "true");
    await expect(find("slot-1")).toContainText("一并算");
    // Another question keeps what speaks of it.
    await find("query-handover").press("ArrowUp");
    await expect(find("query-origin")).toBeChecked();
    await expect(find("slot-1")).toContainText("成串挂着卖");
    await expect(find("slot-2")).toBeEmpty();
    await go("query-made", "cite-knot");
    await picture("ready");
    await go("ask");
    await stage("reply");
    await expect(find("clock")).toHaveText("18:00");
    await expect(find("case").locator(".lost-story")).toContainText(/亲手扎的吗.*这做工.*成串挂着卖.*正好也有.*邻镇集上买的.*带着定金走/);
    for (const way of ["terms", "refund", "hire"]) await expect(find(way)).toBeVisible();
    await picture("reply-swindler");
    await speak("en");
    await picture("reply-swindler", "en-light-1280x720");
    await speak("zh");
    await go("terms");
    await expect(find("outcome")).toContainText("集上的价钱");
    await expect(find("fin")).toHaveText("完");
    await expect(find("case")).toContainText("未必还是这样");
    await picture("ending-swindler");

    // Back on the third day the same visitor can be found out another way.
    await go("rewind");
    await stage("tea");
    await expect(find("case")).toContainText("心里都没底");
    await go("pedlar", "added", "boat", "next", "craft", "next", "query-handover");
    await expect(find("cite-nod")).toHaveCount(0);
    await go("cite-ticket", "cite-deposit", "ask", "refund");
    await expect(find("outcome")).toContainText("定金");

    // The other two can make a lantern. Without the peddler, what the maker and the neighbours say tells them apart.
    await go("again");
    expect(JSON.parse((await kept("lantern.stranger-2"))!).route).toBe("master");
    await go("hit-rib", "deposit", "paid", "survey", "craft", "next", "zhou", "next");
    await stage("notes");
    await expect(find("clock")).toHaveText("11:45");
    await expect(find("case")).toContainText("离交灯还早");
    await go("query-made", "cite-craft");
    await expect(find("case").locator('[data-testid="stranger-cite-mark"], [data-testid="stranger-cite-seen"]')).toHaveCount(0);
    await go("cite-rib", "ask");
    await expect(find("say")).toContainText("还缺一句话");
    await go("query-origin", "cite-walkout", "ask");
    await stage("reply");
    await expect(find("case").locator(".lost-story")).toContainText(/手工煨出来.*照铺里伙计的算.*送纸是我/);
    await picture("reply-master");
    await go("hire");
    await expect(find("outcome")).toContainText("云锦灯坊");
    await picture("ending-master");

    await go("again", "hit-knot", "deposit", "paid", "survey", "craft", "next", "guest", "supper-home");
    await expect(find("case")).toContainText("再给我添半盏");
    await expect(find("case")).toContainText("邻镇口音");
    await go("next", "query-handover");
    await expect(find("say")).toContainText("只有一句");
    await go("query-origin", "cite-slip", "cite-bind", "ask");
    await stage("reply");
    await expect(find("case").locator(".lost-story")).toContainText(/三道线.*邻镇口音.*纸行/);
    await picture("reply-fugitive");
    await go("hire");
    await expect(find("outcome")).toContainText("欠条");
    await go("close");
    expect(await lantern.tick()).toBe(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("goes on to the end with a bookmark of the earlier edition, kept under its old name", async ({ lantern }) => {
    test.setTimeout(240_000);
    const { open, find, stage, go, picture, keep, kept, reopen } = story(lantern);
    await openPage(lantern);
    const old = JSON.stringify({ version: 2, route: "swindler",
      moves: ["paper", "deposit", "paid", "pedlar", "added", "zhou", "next", "guest", "next"] });
    await keep("lantern.stranger-1", old);
    await open.click();
    await stage("notes");
    await expect(find("case")).toContainText("带哪几句去见客人");
    await expect(find("query-handover")).toHaveCount(0);
    await expect(find("case").locator(".stranger-journal button").first()).toContainText("不胜酒力");
    await go("cite-claim", "ask");
    await expect(find("doubt")).toBeVisible();
    await reopen();
    await expect(find("doubt")).toBeVisible();
    await go("back");
    await expect(find("cite-claim")).toHaveAttribute("aria-pressed", "true");
    await go("cite-claim", "cite-mass", "ask");
    await stage("question");
    await go("debt");
    await expect(find("doubt")).toBeVisible();
    await go("back", "passage");
    await expect(find("doubt")).toBeVisible();
    await picture("old-doubt");
    await go("back", "boat", "next", "cite-ticket", "ask", "passage");
    await stage("reply");
    await expect(find("terms")).toBeVisible();
    await go("terms");
    await expect(find("outcome")).toContainText("集上的价钱");
    await expect(find("fin")).toBeVisible();
    // What is played is kept under the new name, in the edition it was, and the old name keeps what it had.
    expect(await kept("lantern.stranger-1")).toBe(old);
    expect(JSON.parse((await kept("lantern.stranger-2"))!).version).toBe(2);
    await go("rewind");
    await stage("tea");
    await expect(find("case")).not.toContainText("心里都没底");
    await go("pedlar", "added", "boat", "next", "zhou", "next", "cite-deposit", "cite-ticket", "ask", "passage");
    await expect(find("terms")).toHaveCount(0);
    await go("refund");
    await expect(find("outcome")).toContainText("定金");
    await go("again");
    await stage("lamp");
    expect(JSON.parse((await kept("lantern.stranger-2"))!).version).toBe(3);
    expect(await kept("lantern.stranger-1")).toBe(old);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("waits until the boat has left, in English in a small window by night", async ({ lantern }) => {
    const { page, open, find, go, picture, keep } = story(lantern);
    await openPage(lantern);
    await keep("lantern.stranger-2", JSON.stringify({ version: 3, route: "swindler", moves: [] }));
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
