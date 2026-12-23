import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import { feedPeople, known, stamp } from "../support/people.ts";
import { canvasData, cellOnScreen, clearTheMap, clickCell, mapAtRest, mapDrawn, mouseOnMap, onTheMap, riverCell } from "../support/play.ts";
import { feedFrame, openFirstDay, playerOf, recordSent, sentSoFar } from "../support/slice.ts";
import { drawing, npcsOf, stand } from "../support/sprites.ts";

// What a click on the map does where there is nothing to click, and what the page says when the core would not take a click.

test.use({ map: true });

/** A point of the map that is on no cell of the town and on nothing of the page: the margin round the town. */
async function marginSpot(page: Page): Promise<{ x: number; y: number }> {
  await mapDrawn(page);
  const spot = await page.evaluate(() => {
    const { view, play } = window.__lantern;
    const map = document.querySelector<HTMLCanvasElement>('[data-testid="map"]');
    const town = play.scene;
    if (map === null || town === null) return null;
    const box = map.getBoundingClientRect();
    for (let y = box.height - 6; y > 0; y -= 12) {
      for (let x = 6; x < box.width; x += 12) {
        const cell = view.cellAt(x, y);
        const off = cell.x < 0 || cell.y < 0 || cell.x >= town.width || cell.y >= town.height;
        if (off && view.pickAt(x, y) === null && document.elementFromPoint(box.left + x, box.top + y) === map) return { x, y };
      }
    }
    return null;
  });
  if (spot === null) throw new Error("no part of the margin is free of the page");
  return spot;
}

test("a click outside the town sends nothing, keeps the pick and shows nothing", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await recordSent(page);
  await page.evaluate(() => window.__lantern.play.onFocus?.("cha_laoban"));
  await expect.poll(async () => (await canvasData(page)).selected).toBe("cha_laoban");

  await page.getByTestId("map").click({ position: await marginSpot(page) });
  // A cell of the town takes the next click, so the one before it has been handled when the move of this one is out.
  const water = await riverCell(page);
  await clickCell(page, water.x, water.y);
  await expect.poll(async () => (await sentSoFar(page)).length).toBe(1);
  const sent = (await sentSoFar(page))[0];
  expect(sent?.type).toBe("move");
  expect((await canvasData(page)).selected).toBe("");
  await expect(page.getByTestId("host-notice")).toHaveCount(0);
});

test("a click outside the town leaves the note of a person open", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await recordSent(page);
  await page.evaluate(() => window.__lantern.play.onFocus?.("cha_laoban"));
  await expect(page.getByTestId("person-card")).toBeVisible();
  await page.getByTestId("map").click({ position: await marginSpot(page) });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("person-card")).toBeVisible();
  expect((await canvasData(page)).selected).toBe("cha_laoban");
  expect(await sentSoFar(page)).toEqual([]);
});

test("says in the language of the page that the core would not take a click, and keeps the original for the console", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  const original = "the core refused 1 player input: lantern_core.inputs.InputError: player action move: y must be an int in [0, 10000], got -2";
  await page.evaluate((message) => {
    const client = window.__lantern.client as unknown as { onMessage(message: unknown): void };
    client.onMessage({ type: "notice", code: "input_refused", message });
  }, original);
  const notice = page.getByTestId("host-notice");
  await expect(notice).toHaveText("You can't do that just now.");
  await lantern.switchLang("zh");
  await expect(notice).toHaveText("现在还做不了这件事。");
  expect(lantern.consoleLines.some((line) => line.includes("input_refused") && line.includes(original))).toBe(true);
});

// --- The person on the map -------------------------------------------------------------------------------------------------

/** The first morning, the whole town in view, and nothing of the page over the map that a test can put away. What the page sends is recorded. */
async function openTown(lantern: Parameters<typeof openFirstDay>[0]): Promise<void> {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await recordSent(page);
}

/** A person of the town whose figure is on the map with nothing of the page or the town over it. */
async function inTheOpen(page: Page): Promise<{ id: string; x: number; y: number; body: { x: number; y: number } }> {
  for (const npc of await npcsOf(page)) {
    const body = await bodyOf(page, npc.id);
    if ((await onTheMap(page, body)) && (await pickAt(page, body))?.id === npc.id) return { id: npc.id, x: npc.x, y: npc.y, body };
  }
  throw new Error("nobody stands in the open");
}

const bodyOf = async (page: Page, id: string): Promise<{ x: number; y: number }> => {
  const spot = await page.evaluate((who) => window.__lantern.view.bodyPositionOf(who), id);
  if (spot === null) throw new Error(`no ${id} on the map`);
  return spot;
};
const pickAt = (page: Page, spot: { x: number; y: number }) => page.evaluate(([x, y]) => window.__lantern.view.pickAt(x as number, y as number), [spot.x, spot.y]);
const outlined = async (page: Page): Promise<string[]> => (await drawing(page)).people.filter((p) => p.outlined).map((p) => p.id);
const labelled = async (page: Page): Promise<string[]> => (await drawing(page)).headLabels.map((t) => t.id);
const middleOf = (box: { x: number; y: number; w: number; h: number }): { x: number; y: number } => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

test("a click on the tag over a head is a click on the person, and the tag stays under the pointer for the next one", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  await clearTheMap(page);
  // A tag that hangs over open ground, so that nothing but the tag is there for the click.
  let found: { id: string; at: { x: number; y: number } } | null = null;
  for (const label of (await drawing(page)).headLabels) {
    const at = middleOf(label);
    if ((await onTheMap(page, at)) && (await pickAt(page, at)) === null) {
      found = { id: label.id, at };
      break;
    }
  }
  if (found === null) throw new Error("no tag over open ground");
  const map = page.getByTestId("map");

  await map.hover({ position: found.at });
  await expect.poll(() => outlined(page)).toEqual([found.id]);
  await expect(map).toHaveCSS("cursor", "pointer");
  // The tag stays while the pointer is on it, or the click that follows would find nothing there.
  await page.waitForTimeout(300);
  expect(await labelled(page)).toContain(found.id);

  await map.click({ position: found.at });
  await expect.poll(async () => (await canvasData(page)).selected).toBe(found.id);
  await page.waitForTimeout(300);
  expect(await labelled(page)).toContain(found.id);
  expect(await sentSoFar(page)).toEqual([]);
  // The one who is picked already, clicked again, is one to talk to: the manager walks up, or talks where they are near.
  await page.waitForTimeout(400);
  await map.click({ position: found.at });
  await expect.poll(async () => (await sentSoFar(page)).length).toBeGreaterThan(0);
  expect(["move", "talk"]).toContain((await sentSoFar(page))[0]?.type);
});

test("a click on the name tag under the feet is a click on the person", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  await clearTheMap(page);
  const map = page.getByTestId("map");
  const who = await inTheOpen(page);
  await map.hover({ position: who.body });
  await expect.poll(async () => (await drawing(page)).nameTags.length).toBe(1);
  const tag = (await drawing(page)).nameTags[0];
  if (tag === undefined) throw new Error("no name tag");
  const at = middleOf(tag);
  expect(await onTheMap(page, at)).toBe(true);
  await map.hover({ position: at });
  await page.waitForTimeout(300);
  expect((await drawing(page)).nameTags.map((t) => t.name)).toEqual([tag.name]);
  await map.click({ position: at });
  await expect.poll(async () => (await canvasData(page)).selected).toBe(who.id);
  expect(await sentSoFar(page)).toEqual([]);
});

test("somebody who has just walked on is still picked where they were, for half a second", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  await clearTheMap(page);
  // The clock of the map is held, so that half a second is as long as the test says.
  await page.evaluate(() => {
    const w = window as unknown as { __now: number };
    w.__now = 100;
    window.__lantern.view.clock = () => w.__now;
  });
  // Somebody walks from open ground south of the tavern to the west, and leaves nothing behind.
  const who = "zhou_zhanggui";
  await stand(page, { [who]: { x: 33, y: 29 } });
  const was = await bodyOf(page, who);
  await stand(page, { [who]: { x: 29, y: 29 } });
  expect(await onTheMap(page, was)).toBe(true);
  expect(await pickAt(page, was)).toBeNull();

  await page.getByTestId("map").click({ position: was });
  await expect.poll(async () => (await canvasData(page)).selected).toBe(who);
  expect(await sentSoFar(page)).toEqual([]);

  // Half a second on, the same click is on the ground.
  await page.evaluate(() => {
    (window as unknown as { __now: number }).__now = 100.7;
  });
  const water = await riverCell(page);
  await clickCell(page, water.x, water.y);
  await expect.poll(async () => (await canvasData(page)).selected).toBe("");
  await page.getByTestId("map").click({ position: was });
  await expect.poll(async () => (await sentSoFar(page)).map((m) => m.type)).toEqual(["move", "move"]);
  expect((await canvasData(page)).selected).toBe("");
});

test("a tag that has just moved off a house is still clicked where it was, for half a second", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  await clearTheMap(page);
  await page.evaluate(() => {
    const w = window as unknown as { __now: number };
    w.__now = 100;
    window.__lantern.view.clock = () => w.__now;
  });
  // A tag that hangs over a house, where a click means the house once the tag is gone.
  let found: { id: string; at: { x: number; y: number }; place: string } | null = null;
  for (const label of (await drawing(page)).headLabels) {
    const at = middleOf(label);
    const under = await pickAt(page, at);
    if (found === null && under?.kind === "place" && (await onTheMap(page, at))) found = { id: label.id, at, place: under.id };
  }
  if (found === null) throw new Error("no tag over a house");
  const { id, at, place } = found;
  await stand(page, { [id]: { x: 33, y: 29 } });
  await expect.poll(async () => (await drawing(page)).headLabels.some((box) => at.x >= box.x && at.x <= box.x + box.w && at.y >= box.y && at.y <= box.y + box.h)).toBe(false);

  await page.getByTestId("map").click({ position: at });
  await expect.poll(async () => (await canvasData(page)).selected).toBe(id);
  expect(await sentSoFar(page)).toEqual([]);

  // Half a second on, the same click is on the house.
  await page.evaluate(() => {
    (window as unknown as { __now: number }).__now = 100.7;
  });
  await page.getByTestId("map").click({ position: at });
  await expect.poll(async () => (await sentSoFar(page)).map((m) => m.place)).toEqual([place]);
  expect((await canvasData(page)).selected).toBe("");
});

/** Whether two boxes on the map's own element lie over one another. */
const meets = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("no tag and no line of speech lies over the button that hangs over the map for a thing to look at", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  await page.getByTestId("slip-head").click();
  // The manager on open ground south of the tavern, with a thing within reach to look at, and somebody beside them who says something.
  const me = { x: 31, y: 29 };
  const line = { zh: "我还得回去点一遍竹料。总管，告辞了。", en: "I have to go back and count the bamboo again. Good day to you." };
  await stand(page, { li_er: { x: me.x + 1, y: me.y } }, { player: { ...(await playerOf(page)), ...me, look: ["t_rail"] }, bubbles: [{ npc: "li_er", text: line, until: 1e9 }] });
  await expect(page.getByTestId("chip-look-thing")).toBeVisible();
  const stack = page.getByTestId("chip-acts").locator(".chip-stack");
  const buttons = async (): Promise<{ x: number; y: number; w: number; h: number }> => {
    const [box, base] = [await stack.boundingBox(), await page.getByTestId("map").boundingBox()];
    if (box === null || base === null) throw new Error("no button over the map");
    return { x: box.x - base.x, y: box.y - base.y, w: box.width, h: box.height };
  };
  await expect.poll(async () => (await drawing(page)).headLabels.length).toBeGreaterThan(10);
  await expect.poll(() => page.evaluate(() => window.__lantern.view.speechBoxes().length)).toBe(1);
  await expect
    .poll(async () => {
      const button = await buttons();
      const lines = await page.evaluate(() => [...window.__lantern.view.speechBoxes()]);
      return [...(await drawing(page)).headLabels, ...lines].filter((box) => meets(box, button)).length;
    })
    .toBe(0);
  // Somebody above the manager, far enough up for the name tag under their feet to fall on the button.
  const button = await buttons();
  let row: number | null = null;
  for (let up = 1; up <= 8 && row === null; up++) {
    const foot = await cellOnScreen(page, me.x, me.y - up);
    if (meets({ x: foot.x - 30, y: foot.y + 7, w: 60, h: 24 }, button)) row = me.y - up;
  }
  if (row === null) throw new Error("no row from which a name tag would fall on the button");
  await stand(page, { zhou_zhanggui: { x: me.x, y: row } });
  await mouseOnMap(page, await bodyOf(page, "zhou_zhanggui"), "hover");
  await expect.poll(async () => (await drawing(page)).nameTags.length).toBe(1);
  await expect.poll(async () => (await drawing(page)).nameTags.filter((tag) => meets(tag, button)).length).toBe(0);
});

// --- A person in the book ------------------------------------------------------------------------------------------------

async function openPeople(page: Page): Promise<void> {
  await page.getByTestId("btn-notebook").click();
  await page.getByTestId("workspace-tab-people").click();
  await expect(page.getByTestId("people-leaf")).toBeVisible();
}

test("a person pressed in the book is picked on the map, which goes to them with their note open", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await feedPeople(page);
  await recordSent(page);
  const zoom = await zoomOf(page);
  // The middle of the line of the Teahouse Keeper, which is on no button.
  await openPeople(page);
  await page.locator('[data-testid="people-line"][data-person="cha_laoban"]').click();
  await expect(page.getByTestId("notebook")).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("person-card")).toHaveAttribute("data-person", "cha_laoban");
  await expect.poll(async () => (await canvasData(page)).selected).toBe("cha_laoban");
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(zoom);
  await mapAtRest(page);
  const near = await page.evaluate(() => {
    const at = window.__lantern.view.bodyPositionOf("cha_laoban");
    const map = document.querySelector('[data-testid="map"]')?.getBoundingClientRect();
    if (at === null || map === undefined) return null;
    return { dx: Math.abs(at.x - map.width / 2), dy: Math.abs(at.y - map.height / 2), width: map.width, height: map.height, top: document.elementFromPoint(map.left + at.x, map.top + at.y)?.getAttribute("data-testid") };
  });
  if (near === null) throw new Error("no person");
  // Where the town goes on past them the person is in the middle of the map, and nothing lies over them.
  expect(near.dx).toBeLessThan(near.width / 4);
  expect(near.dy).toBeLessThan(near.height / 4);
  expect(near.top).toBe("map");
  await expect(page.getByTestId("topbar-task")).toHaveAttribute("data-open", "false");
  expect(await sentSoFar(page)).toEqual([]);
});

test("a person in the book can be pressed with the keyboard, and the hearts on the line still open their card", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await feedPeople(page);
  await openPeople(page);
  const line = page.locator('[data-testid="people-line"][data-person="li_laotai"]');
  await line.getByTestId("hearts").click();
  await expect(page.getByTestId("hearts-card")).toBeVisible();
  await expect(page.getByTestId("notebook")).toHaveAttribute("data-open", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("hearts-card")).toHaveCount(0);
  await line.getByTestId("people-go").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("notebook")).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("person-card")).toHaveAttribute("data-person", "li_laotai");
});

// --- The slip over the map -----------------------------------------------------------------------------------------------

const slip = (page: Page) => page.getByTestId("topbar-task");

test("a press on the map folds the open slip, also one that only drags the map", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await recordSent(page);
  await expect(slip(page)).toHaveAttribute("data-open", "true");
  // A press on the margin of the town, which sends nothing and walks nowhere.
  const margin = await marginSpot(page);
  await page.getByTestId("map").click({ position: margin });
  await expect(slip(page)).toHaveAttribute("data-open", "false");
  expect(await sentSoFar(page)).toEqual([]);

  await page.getByTestId("slip-head").click();
  await expect(slip(page)).toHaveAttribute("data-open", "true");
  const box = await page.getByTestId("map").boundingBox();
  if (box === null) throw new Error("no map");
  await page.mouse.move(box.x + margin.x, box.y + margin.y);
  await page.mouse.down();
  await page.mouse.move(box.x + margin.x + 30, box.y + margin.y - 30, { steps: 3 });
  await page.mouse.up();
  await expect(slip(page)).toHaveAttribute("data-open", "false");
});

test("a press on the slip and on what is in it leaves it open, also where the press starts a walk", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await recordSent(page);
  await page.getByTestId("slip-why").locator("summary").click();
  await page.getByTestId("task-more").locator("summary").click();
  await expect(slip(page)).toHaveAttribute("data-open", "true");
  await page.getByTestId("task-do").click();
  await expect.poll(async () => (await sentSoFar(page)).map((m) => m.type)).toEqual(["move"]);
  await lantern.settled();
  await lantern.settled();
  await expect(slip(page)).toHaveAttribute("data-open", "true");
});

test("a walk that starts from elsewhere folds the slip, which stays as it is opened while the walk goes on", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await recordSent(page);
  await page.evaluate(() => window.__lantern.play.onFocus?.("li_laotai"));
  await expect(slip(page)).toHaveAttribute("data-open", "true");
  await page.getByTestId("card-talk").click();
  await expect.poll(async () => (await sentSoFar(page)).map((m) => m.type)).toEqual(["move"]);
  await expect(slip(page)).toHaveAttribute("data-open", "false");
  await page.getByTestId("slip-head").click();
  await expect(slip(page)).toHaveAttribute("data-open", "true");
  // A later frame of the walk does not shut it again.
  await stand(page, {}, { player: { ...(await playerOf(page)), activity: "walk" } });
  await lantern.settled();
  await expect(slip(page)).toHaveAttribute("data-open", "true");
});

// --- The wheel after a list ----------------------------------------------------------------------------------------------

/** A point of the window where only the map lies: the first such point of a grid over the map, from the top left. */
async function bareMap(page: Page): Promise<{ x: number; y: number }> {
  const spot = await page.evaluate(() => {
    const map = document.querySelector<HTMLCanvasElement>('[data-testid="map"]');
    if (map === null) return null;
    const box = map.getBoundingClientRect();
    for (let y = box.top + 100; y < box.bottom; y += 20) {
      for (let x = box.left + 100; x < box.right; x += 20) {
        if (document.elementFromPoint(x, y) === map) return { x, y };
      }
    }
    return null;
  });
  if (spot === null) throw new Error("nowhere is the map bare");
  return spot;
}

const zoomOf = (page: Page): Promise<number> => page.evaluate(() => window.__lantern.view.camera.zoom);

/** Turns the wheel once where the pointer is, which zooms the map in if the map takes it. */
async function turnWheel(page: Page): Promise<void> {
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(100);
}

test("the wheel rests for a moment after a sheet under the pointer has closed", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  await page.getByTestId("board-toggle").click();
  await expect(page.getByTestId("board")).toHaveAttribute("data-open", "true");
  // A point of the sheet under which the map lies, low enough to be clear of the slip that opens again when the sheet has gone.
  const spot = await page.getByTestId("board").evaluate((sheet) => {
    const box = sheet.getBoundingClientRect();
    for (let y = box.bottom - 30; y > box.top; y -= 20) {
      for (let x = box.left + 30; x < box.right; x += 20) {
        const under = document.elementsFromPoint(x, y).filter((element) => !sheet.contains(element));
        if (under[0]?.getAttribute("data-testid") === "map") return { x, y };
      }
    }
    return null;
  });
  if (spot === null) throw new Error("no part of the sheet lies over the map");
  await page.mouse.move(spot.x, spot.y);
  await lantern.settled();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board")).toHaveAttribute("data-open", "false");
  await expect.poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-testid"), spot)).toBe("map");
  const before = await zoomOf(page);
  await turnWheel(page);
  expect(await zoomOf(page)).toBe(before);
  await page.waitForTimeout(600);
  await turnWheel(page);
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(before);
});

test("the wheel rests for a moment after a list under the pointer has scrolled, also where the pointer has left it", async ({ lantern }) => {
  const page = lantern.page;
  await openFirstDay(lantern);
  await page.getByTestId("map-fit").click();
  await mapAtRest(page);
  // Everybody is known, so the list of the people is longer than its page.
  const everybody = (await npcsOf(page)).map((n) => [n.id, known({ met: [stamp(8, 0, null)] })] as const);
  await feedPeople(page, Object.fromEntries(everybody));
  await page.getByTestId("btn-notebook").click();
  await page.getByTestId("workspace-tab-people").click();
  const list = page.getByTestId("people-lines");
  await expect(list).toBeVisible();
  const scrolled = () => list.evaluate((el) => {
    for (let node: Element | null = el; node !== null; node = node.parentElement) if (node.scrollTop > 0) return node.scrollTop;
    return 0;
  });
  const box = await list.boundingBox();
  if (box === null) throw new Error("no list");
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.wheel(0, 300);
  await expect.poll(scrolled).toBeGreaterThan(0);
  const spot = await bareMap(page);
  const before = await zoomOf(page);
  await page.mouse.move(spot.x, spot.y);
  await turnWheel(page);
  expect(await zoomOf(page)).toBe(before);
  await page.waitForTimeout(600);
  await turnWheel(page);
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(before);
});

// --- The note of a person ------------------------------------------------------------------------------------------------

test.describe("in the smallest window, with the note of a person open", () => {
  test.use({ viewport: { width: 1200, height: 600 } });

  test("Esc puts the note away, after the pages that lie over it", async ({ lantern }) => {
    const page = lantern.page;
    await openFirstDay(lantern);
    await page.evaluate(() => window.__lantern.play.onFocus?.("li_er"));
    await expect(page.getByTestId("person-card")).toBeVisible();
    await page.getByTestId("board-toggle").click();
    await expect(page.getByTestId("board")).toHaveAttribute("data-open", "true");
    await lantern.settled();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("board")).toHaveAttribute("data-open", "false");
    await expect(page.getByTestId("person-card")).toBeVisible();
    await lantern.settled();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("person-card")).toHaveCount(0);
    await expect.poll(async () => (await canvasData(page)).selected).toBe("");
  });

  test("a button of the page does what it says, at once", async ({ lantern }) => {
    const page = lantern.page;
    await openFirstDay(lantern);
    await page.getByTestId("map-fit").click();
    await mapAtRest(page);
    await recordSent(page);
    const zoom = (): Promise<number> => page.evaluate(() => window.__lantern.view.camera.zoom);
    const fitted = await zoom();
    await page.getByTestId("map-zoom-in").click();
    await expect.poll(zoom).toBeGreaterThan(fitted);
    await page.evaluate(() => window.__lantern.play.onFocus?.("li_er"));
    await expect(page.getByTestId("person-card")).toBeVisible();
    // The buttons of the camera are there, with nothing over them, and one press does it.
    for (const id of ["map-zoom-in", "map-zoom-out", "map-fit"]) {
      const clear = await page.getByTestId(id).evaluate((button) => {
        const box = button.getBoundingClientRect();
        return [box.top + 3, box.bottom - 3].every((y) => button.contains(document.elementFromPoint(box.left + box.width / 2, y)));
      });
      expect(clear, id).toBe(true);
    }
    await page.getByTestId("map-fit").click({ timeout: 5_000 });
    await expect.poll(zoom).toBeCloseTo(fitted, 6);
    await expect(page.getByTestId("person-card")).toBeVisible();
    expect(await sentSoFar(page)).toEqual([]);
    // A page that is opened has the note out of its way.
    await page.getByTestId("board-toggle").click();
    await expect(page.getByTestId("board")).toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("person-card")).toBeHidden();
    await page.getByTestId("board-toggle").click();
    await expect(page.getByTestId("person-card")).toBeVisible();
  });
});

test("the step that looks at the water under the bridge walks to the near end of the bridge, where it can be seen, and then looks", async ({ lantern }) => {
  const page = lantern.page;
  await openTown(lantern);
  const step = {
    id: "t_how_broke",
    kind: "lead",
    job: "truth",
    text: { zh: "桥到底是怎么坏的？", en: "How did the bridge really break?" },
    next: { zh: "去桥下看看。", en: "Look under the bridge." },
    state: "open",
    action: { verb: "look", place: "p_under_bridge" },
  };
  const at = async (x: number, y: number, look: string[]): Promise<void> => feedFrame(page, { tracked: step.id, tasks: [step], player: { ...(await playerOf(page)), x, y, look } });
  const act = page.getByTestId("task-do");
  const last = async (): Promise<Record<string, unknown> | undefined> => (await sentSoFar(page)).at(-1);
  const count = async (): Promise<number> => (await sentSoFar(page)).length;

  // From the east street and from the west one. The water has no door to walk to, and the middle of the bridge, where a click on its name goes, is a cell too far from it.
  for (const [x, y, end] of [[40, 15, 28], [8, 15, 24]] as const) {
    await at(x, y, []);
    if (!(await act.isVisible())) await page.getByTestId("slip-head").click();
    const before = await count();
    await act.click();
    await expect.poll(count).toBe(before + 1);
    expect(await last()).toMatchObject({ type: "move", x: end, y: 16 });
  }
  await at(24, 16, ["p_under_bridge"]);
  if (!(await act.isVisible())) await page.getByTestId("slip-head").click();
  await act.click();
  await expect.poll(async () => (await last())?.type).toBe("look");
  expect(await last()).toMatchObject({ type: "look", at: "p_under_bridge" });
});
