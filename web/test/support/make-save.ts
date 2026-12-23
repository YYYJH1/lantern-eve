// Makes a save with model requests in it by playing a build in a browser, with no model configured, as a player does: Start without the tutorial,
// walk up to Granny Li, ask her for the bamboo and one question (which sends the requests of a talk, and no model answers them), take leave, walk on
// and save from the menu. The replay of that save is written to a file, which the tests of the saves use. Only what the page shows is used, so the
// build may be a production build of this version or of a version before.
//
//   npm run build
//   node test/support/make-save.ts --dist dist --out test/support/bridge-save-this-version.json
//
// A file made by this version is played again by the tests, so it is made anew whenever a change of content or of what the core keeps changes the
// hashes of a game.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Page } from "@playwright/test";
import type { Replay } from "../../src/shared/protocol.ts";
import { startStaticServer } from "./static-server.ts";

const { values } = parseArgs({ options: { dist: { type: "string" }, out: { type: "string" } } });
if (values.dist === undefined || values.out === undefined) throw new Error("usage: make-save.ts --dist DIR --out FILE");
const dist = path.resolve(values.dist);
const out = path.resolve(values.out);

const SLOW = { timeout: 120_000 };

/** The lines of the talk so far. */
const lines = (page: Page): Promise<number> => page.getByTestId("talk-line").count();

/**
 * Waits until the talk has more than `before` lines, which the act just made adds, and then a little for what follows it: the request it sends, and
 * the word that no model answers. A talk holds the world, so nothing here waits for the clock of the game, and an act that adds no line is not waited
 * for longer than a moment: what the save holds is checked at the end.
 */
async function settled(page: Page, before: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="talk-line"]').length > n, before, { timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(2000);
}

async function play(page: Page, origin: string): Promise<Replay> {
  await page.addInitScript(() => {
    localStorage.setItem("lantern.tutorial", "skipped");
    localStorage.setItem("lantern.hints", "off");
  });
  await page.goto(`${origin}/`);
  await page.locator('[data-testid="opening-start"]:not([disabled])').click(SLOW);
  // The first task is Granny Li's bamboo: its button walks the manager to her and begins the talk.
  await page.getByTestId("task-do").click(SLOW);
  await page.getByTestId("talk-area").waitFor(SLOW);
  let before = await lines(page);
  await page.getByTestId("request-confirm").click(SLOW);
  await settled(page, before);
  before = await lines(page);
  await page.getByTestId("verb-ask").click(SLOW);
  await page.getByTestId("topic-chip").first().click(SLOW);
  await settled(page, before);
  // The talk may be over already: she goes when her time is up.
  const leave = page.getByTestId("verb-leave");
  if ((await leave.count()) > 0) await leave.click({ timeout: 10_000 }).catch(() => undefined);
  await page.getByTestId("talk-area").waitFor({ state: "detached", ...SLOW });
  // Walk on to what the card says next, so that the save has a way walked after the talk.
  const next = page.getByTestId("task-do");
  if ((await next.count()) > 0) await next.click({ timeout: 10_000 }).catch(() => undefined);
  await page.waitForTimeout(5000);
  await page.getByTestId("btn-menu").click();
  await page.getByTestId("btn-save").click(SLOW);
  await page.locator('[data-testid="notice"][data-kind="message"]').waitFor(SLOW);
  return page.evaluate(async () => {
    const wait = <T>(req: IDBRequest<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    // The store of this version, or of the one before it.
    const names = (await indexedDB.databases()).map((db) => db.name);
    const db = await wait(indexedDB.open(names.includes("lantern-eve-saves") ? "lantern-eve-saves" : "lantern-eve"));
    const ids = await wait(db.transaction("saves").objectStore("saves").getAllKeys());
    const row = (await wait(db.transaction("replays").objectStore("replays").get(Math.max(...(ids as number[]))))) as { replay: Replay };
    db.close();
    return row.replay;
  });
}

const server = await startStaticServer({ root: dist, extraConnect: [] });
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: "en-US" });
  const replay = await play(page, server.origin);
  const asked = replay.records.filter((record) => record[2] === "model_result").length;
  if (asked === 0) throw new Error("the save has no model request in it");
  writeFileSync(out, `${JSON.stringify(replay)}\n`);
  console.log(`${values.out}: core ${replay.header.core_version}, content ${String(replay.header.content_hash).slice(0, 8)}, ${replay.records.length} records (${asked} model results), ${replay.end_tick} ticks`);
} finally {
  await browser.close();
  await server.close();
}
