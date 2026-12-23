import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import type { Replay, SaveMeta } from "../../src/shared/protocol.ts";
import { validateReplay } from "../../src/shared/replay.ts";
import { expect, type LanternPage, test } from "../support/fixtures.ts";

// A save opens in the version of the game that made it. These tests give the page saves of the versions before it, in the store those keep
// (`lantern-eve`), made from a real save of version 0.2.0 with model requests in it, and saves of other versions in its own store. The test build
// keeps no older build beside it: versions.json and the page of each older version are served by the test.

const OPENING = "pace=10&map=off";
const OLD = validateReplay(JSON.parse(readFileSync(new URL("../support/bridge-save-0.2.0.json", import.meta.url), "utf8")));
const V020 = { version: "0.2.0", content: String(OLD.header.content_hash), path: "v0.2.0/" };
const EARLIER = "a".repeat(64);

/** The list of older versions that the site has, where `versions` is given, and a page for each of them, in every tab of the browser. */
async function site(context: BrowserContext, versions: Array<{ version: string; content: string; path: string }> | null): Promise<void> {
  if (versions !== null) await context.route(/\/versions\.json$/, (route) => route.fulfill({ json: { versions } }));
  await context.route(/\/v[0-9.]+\/(\?[^/]*)?$/, (route) => route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><title>Older</title><p data-testid="older-page">older</p>' }));
}

async function openPage(lantern: LanternPage, query = OPENING): Promise<void> {
  await lantern.page.addInitScript(() => localStorage.setItem("lantern.tutorial", "skipped"));
  await lantern.page.goto(`${lantern.servers.app.origin}/?${query}`);
  await lantern.waitReady();
  await expect(lantern.page.getByTestId("opening-start")).toBeEnabled({ timeout: 60_000 });
}

/** A save to be written into a store. `replay` is the 0.2.0 save unless another is given, and null writes a record that has no replay. */
interface Seed {
  name: string;
  savedAt: string;
  core?: string;
  content?: string;
  /** Written into the record, as the saves of this store say what made them. */
  made?: boolean;
  auto?: number;
  replay?: null;
}

/** Writes saves into a store of the browser as the page of their version does, and gives the numbers they were given. */
async function seed(page: Page, store: "lantern-eve" | "lantern-eve-saves", saves: Seed[]): Promise<number[]> {
  const rows = saves.map((save) => {
    const header = { ...OLD.header, core_version: save.core ?? OLD.header.core_version, content_hash: save.content ?? OLD.header.content_hash };
    const record = {
      name: save.name,
      savedAt: save.savedAt,
      tick: OLD.final.tick,
      hash: OLD.final.hash,
      ...(save.made === true ? { made: { core: header.core_version, content: header.content_hash } } : {}),
      ...(save.auto === undefined ? {} : { page: { auto: { kind: "morning", day: save.auto, hour: 7, minute: 0 } } }),
    };
    return { record, replay: save.replay === null ? null : { ...OLD, header } };
  });
  return page.evaluate(
    async ([name, list]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore("saves", { keyPath: "id", autoIncrement: true });
          open.result.createObjectStore("replays", { keyPath: "id" });
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const ids: number[] = [];
      for (const { record, replay } of list) {
        const tx = db.transaction(["saves", "replays"], "readwrite");
        const done = new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        const added = tx.objectStore("saves").add(record);
        added.onsuccess = () => {
          ids.push(added.result as number);
          if (replay !== null) tx.objectStore("replays").put({ id: added.result, replay });
        };
        await done;
      }
      db.close();
      return ids;
    },
    [store, rows] as const,
  );
}

interface Store {
  version: number;
  saves: Array<{ id: number; name: string } & Record<string, unknown>>;
  replays: Array<{ id: number; replay: Replay }>;
}

/** Everything in the store of the versions before, or null where the browser has none. */
const storeBefore = (page: Page): Promise<Store | null> =>
  page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((db) => db.name === "lantern-eve")) return null;
    const wait = <T>(req: IDBRequest<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await wait(indexedDB.open("lantern-eve"));
    const saves = (await wait(db.transaction("saves").objectStore("saves").getAll())) as Store["saves"];
    const replays = (await wait(db.transaction("replays").objectStore("replays").getAll())) as Store["replays"];
    db.close();
    return { version: db.version, saves, replays };
  });

const databases = (page: Page): Promise<string[]> => page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name ?? "").sort());
const listed = (page: Page): Promise<SaveMeta[]> => page.evaluate(() => window.__lantern.client.state.saves as unknown as SaveMeta[]);
const versionsAsked = (lantern: LanternPage): number => lantern.network.filter((request) => request.url.endsWith("/versions.json")).length;

/** Starts a game from the opening page, holds it, and saves it under a name. */
async function startAndSave(lantern: LanternPage, name: string): Promise<SaveMeta> {
  const page = lantern.page;
  await page.getByTestId("opening-start").click();
  await expect(page.getByTestId("status")).toHaveText("running");
  await page.evaluate(() => window.__lantern.client.pause());
  await expect(page.getByTestId("status")).toHaveText("paused");
  return page.evaluate((as) => window.__lantern.client.save(as), name);
}

// A save of the versions before with the higher number that is the older one, so that the newest by time is not the newest by number.
const TWO: Seed[] = [
  { name: "the later one", savedAt: "2026-12-01T12:00:00.000Z" },
  { name: "the earlier one", savedAt: "2026-11-01T12:00:00.000Z" },
];

test.describe("saves of other versions", () => {
  test("with nothing from before, the page asks for no list of older versions and makes no store of the versions before", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await openPage(lantern);
    await expect(page.getByTestId("opening-continue-note")).toHaveText("No saved game yet");
    await startAndSave(lantern, "mine");
    await lantern.openMenu();
    await expect(page.getByTestId("select-saves").locator("option")).toHaveCount(1);
    await expect(page.getByTestId("menu-old")).toHaveCount(0);
    await page.reload();
    await lantern.waitReady();
    await expect(page.getByTestId("opening-continue-note")).toHaveText(/^Continue from mine, Day 1 /);
    await page.getByTestId("opening-gallery").click();
    await expect(page.getByTestId("gallery-browser").getByTestId("gallery-name")).toHaveText("mine");
    await expect(page.getByTestId("gallery-old")).toHaveCount(0);
    await expect(page.getByTestId("opening-old")).toHaveCount(0);
    expect(versionsAsked(lantern)).toBe(0);
    expect(await databases(page)).toEqual(["lantern-eve-saves"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("with only a save from before, Continue is off and a line links to its version, and the link moves the save to the front first", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const origin = lantern.servers.app.origin;
    await site(page.context(), [V020]);
    await openPage(lantern);
    await seed(page, "lantern-eve", TWO);
    const seeded = await storeBefore(page);
    await openPage(lantern);
    const line = page.getByTestId("opening-old");
    await expect(line).toHaveAttribute("data-version", "0.2.0");
    expect(await lantern.textsInBothLanguages("opening-old")).toMatchObject({
      en: "You last played version 0.2.0. That game goes on in the version that saved it. Press Continue there to pick it up. Open version 0.2.0",
      zh: "上次玩的是 0.2.0 版，那份进度要在旧版里接着玩。打开后点「继续」，就是这份进度。 打开 0.2.0 版",
    });
    await expect(page.getByTestId("opening-continue")).toBeDisabled();
    await expect(page.getByTestId("opening-continue-note")).toHaveText("");
    const link = page.getByTestId("opening-old-open");
    await expect(link).toHaveAttribute("href", `${origin}/v0.2.0/`);
    expect(await link.getAttribute("target")).toBeNull();
    // Looking changes nothing.
    expect(await storeBefore(page)).toEqual(seeded);

    // The link moves the save it speaks of, which is the newest by time, to the highest number, and then the page goes to its version.
    await link.click();
    await expect(page.getByTestId("older-page")).toBeVisible();
    expect(page.url()).toBe(`${origin}/v0.2.0/`);
    const moved = await storeBefore(page);
    expect(moved?.version).toBe(1);
    expect(moved?.saves).toEqual([seeded?.saves[1], { ...seeded?.saves[0], id: 3 }]);
    expect(moved?.replays).toEqual([seeded?.replays[1], { ...seeded?.replays[0], id: 3 }]);

    // Asked again, nothing moves: the save has the highest number already.
    await openPage(lantern);
    await page.getByTestId("opening-old-open").click();
    await expect(page.getByTestId("older-page")).toBeVisible();
    expect(await storeBefore(page)).toEqual(moved);
    expect(await databases(page)).toEqual(["lantern-eve", "lantern-eve-saves"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("in the menu the older saves are folded away under Load and Delete, each with its version, and the link opens a tab of its own", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const origin = lantern.servers.app.origin;
    await site(page.context(), [V020]);
    await openPage(lantern);
    await seed(page, "lantern-eve", [...TWO, { name: "from the first one", savedAt: "2026-10-01T12:00:00.000Z", core: "0.1.0", content: EARLIER }]);
    await openPage(lantern);
    await startAndSave(lantern, "mine");
    await lantern.openMenu();
    // The list of saves of the game that runs has its own only.
    await expect(page.getByTestId("select-saves").locator("option")).toHaveCount(1);
    const folded = page.getByTestId("menu-old");
    await expect(folded.locator("summary")).toHaveText("Saves from older versions");
    await expect(folded).not.toHaveAttribute("open");
    await folded.locator("summary").click();
    const rows = page.getByTestId("menu-old-save");
    await expect(rows).toHaveCount(3);
    await expect(folded).toContainText("These open in the version that made them. Press Continue there to pick up the one you chose.");
    await expect(rows.nth(0)).toHaveText(/^the later one, Day 1 \d\d:\d\dOpen version 0\.2\.0$/);
    await expect(rows.nth(1)).toHaveText(/^the earlier one, Day 1 \d\d:\d\dOpen version 0\.2\.0$/);
    await expect(rows.nth(2)).toHaveText(/^from the first one, Day 1 \d\d:\d\dVersion 0\.1\.0 is no longer on this site$/);
    await expect(rows.nth(2).getByTestId("menu-old-open")).toHaveCount(0);
    const link = rows.nth(0).getByTestId("menu-old-open");
    await expect(link).toHaveAttribute("href", `${origin}/v0.2.0/`);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
    await lantern.switchLang("zh");
    await expect(folded.locator("summary")).toHaveText("旧版的存档");
    await expect(folded).toContainText("旧版的存档要在旧版里打开。打开后点「继续」，就是你选的那一份。");
    await expect(link).toHaveText("打开 0.2.0 版");
    await expect(rows.nth(2)).toContainText("0.1.0 版已不在网站上");
    await lantern.switchLang("en");

    // The press opens the version in a tab of its own, and the game here stays; the save has moved to the front of its store.
    const tab = page.context().waitForEvent("page");
    await link.click();
    await expect((await tab).getByTestId("older-page")).toBeVisible();
    await expect.poll(async () => (await storeBefore(page))?.saves.map((save) => save.name)).toEqual(["the earlier one", "from the first one", "the later one"]);
    await expect.poll(() => rows.nth(0).getAttribute("data-id")).toBe("4");
    await expect(page.getByTestId("opening")).toHaveCount(0);
    expect((await listed(page)).map((save) => save.name)).toEqual(["mine"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a new save and the autosaves of four mornings leave the store of the versions before as it was", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await openPage(lantern);
    // Four saves that the older page made by itself among two of the player's: that page keeps three of them, this one touches none.
    await seed(page, "lantern-eve", [...TWO, ...[2, 3, 4, 5].map((day) => ({ name: `by itself ${day}`, savedAt: "2026-10-01T12:00:00.000Z", auto: day }))]);
    const seeded = await storeBefore(page);
    expect(seeded?.saves).toHaveLength(6);
    await openPage(lantern);
    await page.getByTestId("opening-start").click();
    await expect(page.getByTestId("status")).toHaveText("running");
    await page.evaluate(() => window.__lantern.client.pause());
    await expect(page.getByTestId("status")).toHaveText("paused");
    await lantern.openMenu();
    await page.getByTestId("btn-save").click();
    await expect.poll(async () => (await listed(page)).length).toBe(1);
    // The page saves by itself at the recap of a morning. The clock of four mornings is put to it, so that it also throws its oldest save out.
    await page.evaluate(async () => {
      const autosave = window.__lantern.play.autosave;
      for (const day of [2, 3, 4, 5]) {
        autosave.afterFrame({ day, hour: 7, minute: 5, phase: "day" }, true);
        await autosave.flush();
      }
    });
    const ours = await listed(page);
    expect(ours.map((save) => (save.page as { auto?: { day: number } } | undefined)?.auto?.day)).toEqual([5, 4, 3, undefined]);
    expect(await storeBefore(page)).toEqual(seeded);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("with saves of both, Continue picks up this version's, and the line is there only where the older save is the newer", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await site(page.context(), [V020]);
    await openPage(lantern);
    const mine = await startAndSave(lantern, "mine");
    await seed(page, "lantern-eve", [{ name: "long ago", savedAt: "2020-01-01T00:00:00.000Z" }]);
    await openPage(lantern);
    await expect(page.getByTestId("opening-continue")).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByTestId("opening-continue-note")).toHaveText(/^Continue from mine, Day 1 \d\d:\d\d$/);
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("opening-old")).toHaveCount(0);
    expect(versionsAsked(lantern)).toBe(0);

    await seed(page, "lantern-eve", [{ name: "since then", savedAt: "2099-01-01T00:00:00.000Z" }]);
    await openPage(lantern);
    await expect(page.getByTestId("opening-old")).toBeVisible();
    await expect(page.getByTestId("opening-continue")).toBeEnabled();
    await expect(page.getByTestId("opening-continue-note")).toHaveText(/^Continue from mine, /);
    expect(await lantern.textsInBothLanguages("opening-continue-note")).toMatchObject({ zh: expect.stringMatching(/^接着玩：mine/) });
    await page.getByTestId("opening-continue").click();
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__lantern.client.state.loaded)).toMatchObject({ id: mine.id, match: true });
    expect(lantern.pageErrors).toEqual([]);
  });

  test("?load= picks the save it names among this version's, and leaves the address once Continue is pressed", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    await openPage(lantern);
    const first = await startAndSave(lantern, "first");
    await page.evaluate(() => window.__lantern.client.resume());
    await lantern.waitForTick(first.tick + 30);
    await page.evaluate(() => window.__lantern.client.pause());
    const second = await page.evaluate(() => window.__lantern.client.save("second"));

    for (const [asked, name, id] of [
      [first.id, "first", first.id],
      [9999, "second", second.id],
    ] as const) {
      await openPage(lantern, `${OPENING}&load=${asked}`);
      await expect(page.getByTestId("opening-continue-note")).toHaveText(new RegExp(`^Continue from ${name}, `));
      expect(page.url()).toContain(`load=${asked}`);
      await page.getByTestId("opening-continue").click();
      await expect(page.getByTestId("opening")).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => window.__lantern.client.state.loaded)).toMatchObject({ id, match: true });
      expect(page.url()).toBe(`${lantern.servers.app.origin}/?${OPENING}`);
    }
    expect(lantern.pageErrors).toEqual([]);
  });

  test("a save that another version left in this store is opened on its page with ?load=, and is not moved", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const origin = lantern.servers.app.origin;
    await site(page.context(), [{ version: "0.1.0", content: EARLIER, path: "v0.1.0/" }]);
    await openPage(lantern);
    const [id] = await seed(page, "lantern-eve-saves", [{ name: "left here", savedAt: "2026-12-01T12:00:00.000Z", core: "0.1.0", content: EARLIER, made: true }]);
    await openPage(lantern);
    // It is not in the list of the game that runs, and Continue does not pick it up.
    expect(await listed(page)).toEqual([]);
    await expect(page.getByTestId("opening-continue")).toBeDisabled();
    await expect(page.getByTestId("opening-old")).toHaveText("You last played version 0.1.0. That game goes on in the version that saved it. Open version 0.1.0");
    await expect(page.getByTestId("opening-old-open")).toHaveAttribute("href", `${origin}/v0.1.0/?load=${id}`);
    await page.getByTestId("opening-old-open").click();
    await expect(page.getByTestId("older-page")).toBeVisible();
    expect(page.url()).toBe(`${origin}/v0.1.0/?load=${id}`);
    expect(await databases(page)).toEqual(["lantern-eve-saves"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("where the site keeps no page of a version, the opening page, the menu and the recordings say so", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    // No versions.json: the site keeps no older version.
    await openPage(lantern);
    await seed(page, "lantern-eve", TWO);
    const seeded = await storeBefore(page);
    await openPage(lantern);
    await expect(page.getByTestId("opening-old")).toHaveText("You last played version 0.2.0, which is no longer on this site. That save can't be opened.");
    expect(await lantern.textsInBothLanguages("opening-old")).toMatchObject({ zh: "上次玩的是 0.2.0 版，那一版已经不在网站上，这份进度打不开了。" });
    await expect(page.getByTestId("opening-old-open")).toHaveCount(0);
    await page.getByTestId("opening-gallery").click();
    await expect(page.getByTestId("gallery-old-gone")).toHaveText(["Version 0.2.0 is no longer on this site", "Version 0.2.0 is no longer on this site"]);
    await expect(page.getByTestId("gallery-old-open")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByTestId("opening-start").click();
    await lantern.openMenu();
    await page.getByTestId("menu-old").locator("summary").click();
    await expect(page.getByTestId("menu-old-gone")).toHaveText(["Version 0.2.0 is no longer on this site", "Version 0.2.0 is no longer on this site"]);
    await expect(page.getByTestId("menu-old-open")).toHaveCount(0);
    expect(await storeBefore(page)).toEqual(seeded);
    expect(versionsAsked(lantern)).toBe(1);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("the recordings of older versions are listed apart with their version, and play on its page in a tab of their own", async ({ lantern }) => {
    test.setTimeout(150_000);
    const page = lantern.page;
    const origin = lantern.servers.app.origin;
    await site(page.context(), [V020]);
    await openPage(lantern);
    await startAndSave(lantern, "mine");
    // A record whose replay is gone cannot be read, and is left out.
    await seed(page, "lantern-eve", [...TWO, { name: "half a save", savedAt: "2026-12-02T12:00:00.000Z", replay: null }]);
    const seeded = await storeBefore(page);
    await openPage(lantern);
    await page.getByTestId("opening-gallery").click();
    await expect(page.getByTestId("gallery-browser").getByTestId("gallery-name")).toHaveText(["mine"]);
    const older = page.getByTestId("gallery-old");
    await expect(older.locator("h3")).toContainText("Recorded in older versions");
    await expect(older.getByTestId("gallery-name")).toHaveText(["the later one", "the earlier one"]);
    await expect(older.getByTestId("gallery-meta").first()).toContainText("core 0.2.0");
    const link = older.getByTestId("gallery-old-open").first();
    await expect(link).toHaveText("Watch in version 0.2.0");
    await expect(link).toHaveAttribute("href", `${origin}/v0.2.0/#replay=save-1`);
    await expect(link).toHaveAttribute("target", "_blank");
    await page.getByTestId("gallery").getByTestId("lang-zh").click();
    await expect(older.locator("h3")).toContainText("旧版录下的");
    await expect(link).toHaveText("在 0.2.0 版里看");
    const tab = page.context().waitForEvent("page");
    await link.click();
    const watched = await tab;
    await expect(watched.getByTestId("older-page")).toBeVisible();
    expect(watched.url()).toBe(`${origin}/v0.2.0/#replay=save-1`);
    // To watch is not to go on with it: nothing is moved.
    expect(await storeBefore(page)).toEqual(seeded);
    expect(lantern.pageErrors).toEqual([]);
  });
});
