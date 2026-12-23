import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import { asPlayer, letGo, loadMoment, recordFollower } from "../support/follower.ts";
import { closeCards } from "../support/real.ts";
import { steady } from "../support/steady.ts";

// The last evening of a real game, as a player has it: the follower's game is loaded at six in the evening of the fifth day, the slip opens the sheet of
// tonight's arrangements, which says who was promised what in the five days, and then the evening goes on to the night. The words over the map name the same
// people one after the other, and the ending page begins with them. Pictures are taken when LANTERN_SHOTS_DIR names a folder.
test.use({ map: true, locale: "zh-CN", colorScheme: "light", viewport: { width: 1280, height: 720 } });

const SHOTS = process.env.LANTERN_SHOTS_DIR ?? "";

let shots = 0;
async function snap(page: Page, name: string, still = true): Promise<void> {
  if (SHOTS === "") return;
  mkdirSync(SHOTS, { recursive: true });
  if (still) {
    await page.waitForTimeout(500);
    await steady(page);
  }
  await page.screenshot({ path: path.join(SHOTS, `tonight-${String(++shots).padStart(2, "0")}-${name}-zh-light-1280x720.png`) });
}

const row = (page: Page, id: string) => page.locator(`[data-testid="tonight-row"][data-row="${id}"]`);

/** The words over the map from the first of the night to the last, each once, as they come while the show plays by itself. */
async function wordsOfTheNight(page: Page): Promise<string[]> {
  const said: string[] = [];
  const director = page.getByTestId("director");
  await expect
    .poll(
      async () => {
        if ((await director.count()) === 0) await closeCards(page);
        return page.evaluate(() => document.querySelector('[data-testid="director"]')?.getAttribute("data-show") ?? null);
      },
      { timeout: 240_000, intervals: [100] },
    )
    .toBe("festival");
  await expect
    .poll(
      async () => {
        const words = await page.evaluate(() => document.querySelector('[data-testid="director-caption"]')?.textContent ?? "");
        if (words !== "" && !said.includes(words)) {
          said.push(words);
          await snap(page, `night-${said.length}`, false);
        }
        return page.getByTestId("ending").isVisible();
      },
      { timeout: 180_000, intervals: [200] },
    )
    .toBe(true);
  return said;
}

test("the slip of the last evening opens who has what, and the night and the ending page are made of it", async ({ lantern }) => {
  test.setTimeout(900_000);
  const page = lantern.page;
  await loadMoment(page, () => lantern.waitReady(), lantern.servers.app.origin, "the last evening", recordFollower(5, 18, 0));
  await asPlayer(page);
  // A page made for a test plays no shows until it is told to.
  await page.evaluate(() => {
    window.__lantern.play.director.enabled = true;
    window.__lantern.registerEndingShow(window.__lantern.festival.show);
  });
  await letGo(page);
  await closeCards(page);

  await expect(page.getByTestId("task-card")).toHaveAttribute("data-id", "t_festival_night");
  await page.getByTestId("tonight-open").click();
  await expect(page.getByTestId("tonight-sheet")).toBeVisible();
  await expect(row(page, "light").getByTestId("tonight-has")).toHaveText("船夫老何");
  await expect(row(page, "lead").getByTestId("tonight-has")).toHaveText("更夫");
  await expect(row(page, "speak").getByTestId("tonight-has")).toHaveText("族长");
  await expect(row(page, "front").getByTestId("tonight-has")).toHaveText("李大、周掌柜");
  await expect(row(page, "front").getByTestId("tonight-left")).toHaveText("都有人了");
  await expect(row(page, "slots").getByTestId("tonight-left")).toHaveAttribute("data-left", "5");
  await expect(page.getByTestId("tonight-note")).toHaveCount(0);
  await snap(page, "sheet");
  await page.getByTestId("tonight-close").click();
  await expect(page.getByTestId("tonight-sheet")).toHaveCount(0);

  const said = await wordsOfTheNight(page);
  expect(said).toEqual([
    "第五天夜里，灯会开始了。",
    "集市上，李大、周掌柜的摊子都点了灯。",
    "更夫敲着锣，走在灯队最前头。",
    "船夫老何点亮了主灯，李老太和周掌柜站在两旁。",
    "族长：「祠堂的灯，一代一代点下来，今年也亮了。愿来年还亮。」",
    "游灯的队伍过了石桥。这一晚，李、周两家的灯挂在了一处。",
  ]);

  const rows = await page.getByTestId("epilogue-line").evaluateAll((lines) => lines.map((line) => [line.getAttribute("data-npc"), line.getAttribute("data-entry")]));
  expect(rows).toHaveLength(20);
  expect(rows.slice(0, 5)).toEqual([
    ["old_he", "given:light"],
    ["gengfu", "given:lead"],
    ["zuzhang", "given:speak"],
    ["li_da", "given:front"],
    ["zhou_zhanggui", "given:front"],
  ]);
  expect(rows.slice(5).filter(([, id]) => id?.startsWith("given:"))).toEqual([]);
  await snap(page, "ending");
  expect(lantern.pageErrors).toEqual([]);
});
