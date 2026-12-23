import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import * as fake from "../support/slice.ts";

// The three things of the corner: a word under each says what the thing is before it is tried. The pages are fake frames.

test.use({ map: true });

const WORDS = {
  zh: { elder: "问族长", notebook: "见闻簿", incense: "快进", stop: "停下" },
  en: { elder: "Ask the elder", notebook: "Notebook", incense: "Skip ahead", stop: "Stop" },
} as const;

/** A frame of the later days in which nothing is to do now, so the burner can be lit: the work is done and the festival waits for its hour. */
const WAITING = {
  time: { day: 5, hour: 6, minute: 10, phase: "day" },
  tracked: "t_festival_night",
  tasks: [{ id: "t_festival_night", kind: "venue", job: "bridge", text: { zh: "灯会之夜", en: "Festival night" }, why: null, next: null, state: "open", blocker: null, action: null, window: { day: 5, from: 18, to: 21, place: "p_bridge" } }],
  commitments: [],
  board: fake.boardKey({ hours: { done: 10, need: 10 }, window: null, truth: { state: "done", last: null }, peace: { state: "done", grudge: 20, acts: fake.peaceActs(["stop_blaming", "work_together", "witnessed_meal"]), witnessed: true } }),
  hud: { verbs: fake.FREE_VERBS },
};

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const boxOf = async (page: Page, selector: string): Promise<Box> => {
  const box = await page.locator(selector).boundingBox();
  if (box === null) throw new Error(`nothing drawn at ${selector}`);
  return box;
};

/** The words under the three things, each in full view with nothing over it, clear of one another and of what is named by `clear`. */
async function expectWords(page: Page, lang: "zh" | "en", clear: string[]): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("no viewport");
  const incense = (await page.getByTestId("btn-skip").count()) > 0 ? "btn-skip" : "incense";
  const things = [
    ["btn-elder", WORDS[lang].elder],
    ["btn-notebook", WORDS[lang].notebook],
    [incense, WORDS[lang].incense],
  ] as const;
  const boxes: Array<[string, Box]> = [];
  for (const [id, words] of things) {
    const word = page.getByTestId(id).locator(".thing-word");
    await expect(word, id).toHaveText(words);
    await expect(word, id).toBeVisible();
    boxes.push([id, await boxOf(page, `[data-testid="${id}"] .thing-word`)]);
  }
  for (const [id, box] of boxes) {
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, `${id} is inside the window`).toBe(true);
    const own = await page.evaluate(([at, x, y]) => document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${at as string}"]`) !== null, [id, box.x + box.width / 2, box.y + box.height / 2] as const);
    expect(own, `${id} has nothing over its word`).toBe(true);
    for (const [other, its] of boxes) if (other !== id) expect(meets(box, its), `${id} and ${other}`).toBe(false);
    for (const selector of clear) expect(meets(box, await boxOf(page, selector)), `${id} and ${selector}`).toBe(false);
  }
}

for (const size of [
  { width: 1200, height: 600 },
  { width: 1280, height: 720 },
]) {
  test.describe(`the words under the things of the corner, ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test("say what each thing is, in both languages and themes, clear of the strip and of the talk", async ({ lantern }) => {
      test.setTimeout(150_000);
      const page = lantern.page;
      await fake.openFirstDay(lantern, {}, fake.GUIDED);
      await fake.primeHelp(page);
      for (const lang of ["zh", "en"] as const) {
        for (const theme of ["light", "dark"] as const) {
          await lantern.setLang(lang);
          await lantern.setTheme(theme);
          await expect(page.getByTestId("menu")).toBeHidden();
          await expectWords(page, lang, ["aside.side"]);
        }
      }
      await fake.startTalk(page, "li_da");
      await expect(page.getByTestId("talk-area")).toBeVisible();
      for (const lang of ["zh", "en"] as const) {
        await lantern.setLang(lang);
        await expect(page.getByTestId("menu")).toBeHidden();
        // The strip of the acts is not on the page during a talk.
        await expectWords(page, lang, ['[data-testid="talk-strip"]']);
      }
    });
  });
}

test("the longer words of a thing are what a reader of the page hears, and show on pointing only where they say more", async ({ lantern }) => {
  const page = lantern.page;
  await fake.openFirstDay(lantern, {}, fake.GUIDED);
  await fake.primeHelp(page);
  for (const id of ["btn-elder", "btn-notebook"]) {
    await page.getByTestId(id).hover();
    await expect(page.getByTestId(id).locator(".thing-tag"), id).toHaveCount(0);
  }
  await expect(page.getByTestId("btn-elder")).toHaveAttribute("aria-label", "Ask the elder");
  await expect(page.getByTestId("btn-notebook")).toHaveAttribute("aria-label", "Notebook");

  await fake.feedFrame(page, WAITING);
  const burner = page.getByTestId("btn-skip");
  await expect(burner).toHaveAttribute("aria-label", "Skip to Day 5, 17:00");
  await expect(burner.locator(".thing-word")).toHaveText("Skip ahead");
  await burner.hover();
  await expect(page.getByTestId("skip-words")).toBeVisible();
  await expect(page.getByTestId("skip-words")).toHaveText("Skip to Day 5, 17:00");

  // While a run is on, the burner stops it, and its word says so.
  await page.evaluate(() => {
    window.__lantern.client.setPace = () => undefined;
    window.__lantern.client.resume = () => undefined;
  });
  await burner.click();
  await expect(burner).toHaveAttribute("data-running", "true");
  await expect(burner.locator(".thing-word")).toHaveText("Stop");
  await burner.hover();
  await expect(page.getByTestId("skip-words")).toHaveText("Stop skipping");
});
