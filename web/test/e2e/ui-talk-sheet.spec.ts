import type { Page } from "@playwright/test";
import { covered } from "../support/apart.ts";
import { expect, type LanternPage, test } from "../support/fixtures.ts";
import { openTheNote } from "../support/note.ts";
import * as fake from "../support/slice.ts";

// A talk is read in one place: the sheet at the foot of the map. These tests look at what is on the sheet and what is not drawn anywhere else,
// at the places of the acts, at a person who has to go, and at the keyboard. The page is fed its frames, with the map on it.
test.use({ map: true });

type Name = { zh: string; en: string };
const n = (zh: string, en: string): Name => ({ zh, en });

const PARTNER = "li_laotai";
const ELSE = n("这话是旁人在说。", "Somebody else is talking here.");
const ASKED = n("栏杆早就松了，没人管。", "The rail has been loose a long while, and nobody saw to it.");
const REFUSED = n("这事先搁着吧。", "Let that wait for now.");
const AGREED = n("成，我叫人送去。", "Very well, I will have it sent over.");
const THANKS = n("你有心了。", "That is thoughtful of you.");
const PARTING = n("我得走了，改日再说。", "I must be off. Another day.");

const lastId = async (page: Page): Promise<string> => String((await fake.sentSoFar(page)).at(-1)?.action_id);
const bubble = (npc: string, text: Name): Record<string, unknown> => ({ npc, until: 999_999, text });
const applied = (action_id: string, tick: number): Record<string, unknown> => ({ kind: "action_ack", tick, action_id, result: "applied", reason: null });

/** A frame in which the partner says this, and somebody else is talking at the same time. */
const say = (page: Page, text: Name, events: unknown[], extra: Record<string, unknown> = {}): Promise<void> => fake.feedFrame(page, { ...extra, bubbles: [bubble(PARTNER, text), bubble("li_da", ELSE)] }, events);

/** How often the words are on the page for the eye: what is there for a screen reader alone is left out of the count. */
const onSheet = (page: Page, words: string): Promise<number> =>
  page.evaluate((sought) => {
    const unseen = [...document.querySelectorAll<HTMLElement>(".sr-only")];
    const was = unseen.map((element) => element.style.display);
    for (const element of unseen) element.style.display = "none";
    const text = document.body.innerText;
    unseen.forEach((element, i) => (element.style.display = was[i] ?? ""));
    return text.split(sought).length - 1;
  }, words);

/** How often the words are drawn over a head on the map, two frames after the last change. */
const onMap = (page: Page, words: string): Promise<number> =>
  page.evaluate(async (sought) => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return window.__lantern.view.texts().bubbles.filter((text) => text.includes(sought)).length;
  }, words);

/** The words are on the screen once, on the sheet, and not over a head. */
async function once(page: Page, words: string): Promise<void> {
  await expect.poll(() => onSheet(page, words), words).toBe(1);
  expect(await onMap(page, words), `over a head: ${words}`).toBe(0);
}

/** Nothing of the talk is outside the sheet: no card of the partner, no request card or line elsewhere, no note over the map. */
async function nothingOutside(page: Page): Promise<void> {
  await expect(page.locator(`[data-testid="person-card"][data-person="${PARTNER}"]`)).toHaveCount(0);
  await expect(page.getByTestId("game-note")).toHaveCount(0);
  const outside = await page.locator('[data-testid="request-card"], [data-testid="request-result"], [data-testid="talk-line"], [data-testid="talk-came"]').evaluateAll((els) => els.filter((el) => el.closest('[data-testid="talk-strip"]') === null).length);
  expect(outside).toBe(0);
}

test.describe("a talk is read in one place", () => {
  test("has each sentence once on the screen, after a question, a refusal, an agreement and a gift", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.answerPreview(page, fake.PREVIEW);
    await fake.startTalk(page, PARTNER);

    await page.getByTestId("verb-ask").click();
    await page.locator('[data-testid="topic-chip"][data-id="t_rail"]').click();
    await say(page, ASKED, [applied(await lastId(page), 3)]);
    await once(page, ASKED.en);
    // The bubble of somebody else is drawn while the talk lasts.
    await expect.poll(() => onMap(page, ELSE.en)).toBe(1);

    await page.getByTestId("verb-entrust").click();
    await page.getByTestId("request-confirm").click();
    await say(page, REFUSED, [{ kind: "entrusted", tick: 4, npc: PARTNER, request: "material", result: "refused", reason: "needs_nod" }, applied(await lastId(page), 4)]);
    await expect(page.getByTestId("request-result").last()).toHaveAttribute("data-ok", "false");
    await once(page, REFUSED.en);
    await once(page, "Granny Li needs someone else's consent first.");

    await page.getByTestId("verb-entrust").click();
    await page.getByTestId("request-confirm").click();
    await say(page, AGREED, [{ kind: "entrusted", tick: 5, npc: PARTNER, request: "material", result: "agreed" }, applied(await lastId(page), 5)]);
    await once(page, AGREED.en);
    await once(page, "Granny Li agreed.");

    await page.getByTestId("gift-open").click();
    await page.getByTestId("gift-item").first().click();
    await say(page, THANKS, [applied(await lastId(page), 6)]);
    await once(page, THANKS.en);

    // Each of the earlier ones is still there, once.
    for (const words of [ASKED, REFUSED, AGREED]) await once(page, words.en);
    await nothingOutside(page);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("has nothing of the talk outside the sheet: no card of the partner, no request card, no note that says it again", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.answerPreview(page, fake.PREVIEW);
    await fake.startTalk(page, PARTNER);
    await nothingOutside(page);

    // The card of somebody else who is picked (here by their name in an answer) stands beside the sheet, as ever.
    await page.evaluate((from) => window.__lantern.play.pointTo("li_da", from), PARTNER);
    await expect(page.locator('[data-testid="person-card"][data-person="li_da"]')).toBeVisible();
    await nothingOutside(page);

    // What the town holds back and what it does for a request are on the sheet: the preview first, then the line under the words.
    await page.getByTestId("verb-entrust").click();
    await expect(page.getByTestId("talk-strip").getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
    await nothingOutside(page);
    await page.getByTestId("request-confirm").click();
    await say(page, AGREED, [{ kind: "entrusted", tick: 3, npc: PARTNER, request: "material", result: "agreed", pending: true }, { kind: "hearts", tick: 3, npc: PARTNER, delta: 1, hearts: 4, why: "kept" }, applied(await lastId(page), 3)]);
    await expect(page.getByTestId("talk-came")).toHaveCount(1);
    await expect(page.getByTestId("talk-came").getByTestId("heart-pop")).toHaveCount(1);
    await expect(page.getByTestId("request-facts")).toHaveText("Granny Li agreed to help. The work is still pending.");
    await nothingOutside(page);

    // Something told that was known already is said under the words, and not over the map.
    await page.getByTestId("verb-tell").click();
    await page.locator('[data-testid="picker-tell"] [data-id="n_clerk"]').click();
    await page.getByTestId("tell-faithful").click();
    await say(page, REFUSED, [{ kind: "told", tick: 4, speaker: "player", listener: PARTNER, outcome: "knew" }, applied(await lastId(page), 4)]);
    await expect(page.getByTestId("talk-facts").last()).toHaveText("Granny Li knew that already.");
    await nothingOutside(page);
    expect(lantern.pageErrors).toEqual([]);
  });
});

// --- The places of the acts --------------------------------------------------------------------------

const WANTS = {
  key: `${PARTNER}|lend|bamboo`,
  token: "572e6130",
  asks: n("请李老太把竹料借给灯会", "Ask Granny Li to lend the bamboo for the bridge"),
  request: { id: "ask_bamboo", label: n("请李老太把竹料送到桥边", "Ask Granny Li to bring the bamboo to the bridge"), body: { kind: "material" }, status: "refused", for: "t_bamboo_first" },
  offer: { id: "role:t_honor_light", label: n("许李老太点主灯的体面差事", "Promise Granny Li the honour of lighting the main lantern"), body: { op: "make", due: 3, what: "role", item: "t_honor_light" } },
};
const KEEP = { kind: "keep", pledge: "k1", due: 3, early: true, what: n("十文工钱", "10 coins in wages"), offer: { id: "keep:k1", label: n("兑现许诺 k1", "Keep promise k1"), body: { op: "keep", id: "k1" } } };
const OTHERS = ["li_da", "li_er"].map((id) => ({ id: `persuade:${id}`, label: n(`请李老太去劝${id}来帮忙`, `Ask Granny Li to talk ${id} into helping`), body: { kind: "persuade", target: id }, status: "open" }));

/** The frame of the first day with a task that asks the partner where an entry came from, which is a button of the sheet. */
function sourceTask(): Record<string, unknown> {
  const frame = fake.tasks() as { tracked: string; tasks: Array<Record<string, unknown>> };
  return { ...frame, tasks: frame.tasks.map((task, i) => (i === 0 ? { ...task, action: { verb: "ask_source", npc: PARTNER, item: "n_clerk" } } : task)) };
}

/** A talk in which every list of the sheet has something to open. */
async function fullTalk(lantern: LanternPage, model: boolean): Promise<void> {
  const page = lantern.page;
  await fake.openFirstDay(lantern, sourceTask());
  await fake.recordSent(page);
  await fake.answerPreview(page, fake.PREVIEW);
  if (model)
    await page.evaluate(() => {
      window.__lantern.client.state.model = { provider: "bailian", keys: { bailian: true } };
    });
  await fake.startTalk(page, PARTNER, sourceTask());
  const player = await fake.playerOf(page);
  const talk = player.talk as Record<string, unknown>;
  await fake.feedFrame(page, { player: { ...player, talk: { ...talk, asks_more: OTHERS, wants: WANTS, keep: KEEP, give: { preferred: WANTS.offer, more: [], ways: [] }, queue: [{ kind: "answer", key: WANTS.key, token: WANTS.token }, KEEP, { kind: "give" }] } } });
}

/** Where each thing of the row of acts stands, to the pixel. */
const places = (page: Page): Promise<string[]> =>
  page.locator('[data-testid="talk-verbs"] > *').evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      return `${el.getAttribute("data-testid") ?? el.className} at ${Math.round(box.x)},${Math.round(box.y)}`;
    }),
  );

test.describe("the acts of a talk", () => {
  for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1200, height: 600 }]) {
    for (const lang of ["zh", "en"] as const) {
      test(`stand apart, and at the same place from the first word to the last, ${size.width}x${size.height} ${lang}`, async ({ lantern }) => {
        const page = lantern.page;
        await page.setViewportSize(size);
        await fullTalk(lantern, size.height === 600);
        await lantern.setLang(lang);
        await expect(page.getByTestId("talk-context")).toHaveAttribute("data-kind", "answer");
        const first = await places(page);
        expect(first.length).toBeGreaterThanOrEqual(6);
        expect(await covered(page.locator('[data-testid="talk-verbs"] > *, [data-testid="talk-portrait"]')), "what lies on each other").toEqual([]);
        const stands = async (when: string): Promise<void> => expect(await places(page), when).toEqual(first);

        // Eight more lines: four questions and their answers.
        for (let i = 0; i < 4; i++) {
          await page.getByTestId("verb-ask").click();
          await stands("the list of topics");
          await page.getByTestId("topic-chip").first().click();
          await say(page, n(`答话${i}，说来话长。`, `Answer ${i}, and it is a long story that runs on for a while.`), [applied(await lastId(page), 3 + i)]);
          await expect(page.getByTestId("talk-line")).toHaveCount(2 * (i + 1));
        }
        await stands("after eight more lines");

        const lists: Array<[string, () => Promise<void>, string]> = [
          ["the other favours", () => page.getByTestId("entrust-more").click(), "picker-entrust"],
          ["what to tell", () => page.getByTestId("verb-tell").click(), "picker-tell"],
          ["what to give", () => page.getByTestId("gift-open").click(), "gift-panel"],
          ["about the person", () => page.getByTestId("talk-about").click(), "talk-about-panel"],
          ["the rest", () => page.getByTestId("context-more").click(), "picker-rest"],
          [
            "what to promise",
            async () => {
              await page.getByTestId("context-more").click();
              await page.getByTestId("picker-rest").getByTestId("picker-option").last().click();
            },
            "picker-promise",
          ],
          ["where it came from", () => page.getByTestId("person-task").click(), "picker-askSource"],
        ];
        for (const [what, open, id] of lists) {
          await open();
          await expect(page.getByTestId(id), what).toBeVisible();
          await stands(what);
          // The button of a task rests while the list that it opens is on the sheet, and the one choice of that list is underlined as a button is.
          const task = page.getByTestId("person-task");
          if (id === "picker-askSource") {
            await expect(task).toBeDisabled();
            const choices = page.getByTestId(id).getByTestId("picker-option");
            if ((await choices.count()) === 1) await expect(choices.locator("svg.underline")).toHaveCSS("opacity", "1");
          } else if ((await task.count()) > 0) await expect(task).toBeEnabled();
          await page.keyboard.press("Escape");
          await expect(page.getByTestId(id), what).toHaveCount(0);
          await stands(`after ${what}`);
        }

        await page.getByTestId("verb-entrust").click();
        await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
        // The button for other favours is not there while a request is on the sheet. The rest stand where they stood.
        expect(await places(page), "a preview").toEqual(first.filter((place) => !place.startsWith("entrust-more")));
        await page.getByTestId("request-confirm").click();
        await say(page, AGREED, [{ kind: "entrusted", tick: 9, npc: PARTNER, request: "material", result: "agreed" }, applied(await lastId(page), 9)]);
        await expect(page.getByTestId("request-result")).toBeVisible();
        await stands("after the result");
        expect(await fake.fitsWidth(page)).toBe(true);
        expect(lantern.pageErrors).toEqual([]);
      });
    }
  }
});

/** The frame of the first day with a task that asks the partner for something: the bamboo, or the request it names. */
function askingTask(request: string | null): Record<string, unknown> {
  const frame = fake.tasks() as { tracked: string; tasks: Array<Record<string, unknown>> };
  return { ...frame, tasks: frame.tasks.map((task, i) => (i === 0 ? { ...task, action: { verb: "entrust", npc: PARTNER, item: request === null ? "bamboo" : null, request } } : task)) };
}

test.describe("a request that a task asks for too", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`has one button on the sheet, which opens its card and puts it away, ${lang}`, async ({ lantern }) => {
      const page = lantern.page;
      await fake.openFirstDay(lantern, askingTask(null));
      await fake.recordSent(page);
      await fake.answerPreview(page, fake.PREVIEW);
      await fake.startTalk(page, PARTNER, askingTask(null), fake.TALK_VERBS, [fake.REQUEST, ...OTHERS]);
      await lantern.setLang(lang);
      const task = page.getByTestId("talk-area").getByTestId("person-task");
      const button = page.getByTestId("verb-entrust");
      const more = page.getByTestId("entrust-more");
      await expect(button).toBeVisible();
      await expect(more).toBeVisible();
      await expect(task).toHaveCount(0);

      // The same task, asking for that very request by its name, and then for another one, which has a button of its own.
      await fake.feedFrame(page, askingTask("material"));
      await expect(task).toHaveCount(0);
      await fake.feedFrame(page, askingTask("join"));
      await expect(task).toHaveCount(1);
      const before = await places(page);

      await button.click();
      await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
      await expect(task).toHaveCount(0);
      await expect(more).toHaveCount(0);
      await expect(button).toBeVisible();

      await button.click();
      await expect(page.getByTestId("request-card")).toHaveCount(0);
      await expect(task).toHaveCount(1);
      expect(await places(page)).toEqual(before);
      expect(lantern.pageErrors).toEqual([]);
    });
  }
});

// --- The note of the task over the talk --------------------------------------------------------------

test.describe("with the note of the task open", () => {
  for (const size of [{ width: 1280, height: 720 }, { width: 1200, height: 600 }]) {
    for (const lang of ["zh", "en"] as const) {
      test(`a request has its words and both its buttons in view, ${size.width}x${size.height} ${lang}`, async ({ lantern }) => {
        const page = lantern.page;
        await page.setViewportSize(size);
        await fake.openFirstDay(lantern);
        await fake.recordSent(page);
        await fake.answerPreview(page, fake.PREVIEW);
        await fake.startTalk(page, PARTNER);
        await lantern.setLang(lang);
        await openTheNote(page);
        const folded = page.locator("#slip-note details:not([open]) > summary");
        // The note is as long as it gets, with its reasons and the other tasks open.
        while ((await folded.count()) > 0) await folded.first().click();

        await page.getByTestId("verb-entrust").click();
        await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
        for (const id of ["request-confirm", "request-cancel"]) {
          await expect(page.getByTestId(id), id).toBeInViewport({ ratio: 1 });
          await page.getByTestId(id).click({ trial: true });
        }
        // Three lines of the terms at the least are read without a scroll.
        const terms = await page.locator('[data-testid="request-card"] .request-terms').evaluate((el) => el.clientHeight);
        expect(terms).toBeGreaterThanOrEqual(72);
        expect(lantern.pageErrors).toEqual([]);
      });
    }
  }
});

// --- The portrait ------------------------------------------------------------------------------------

test.describe("the portrait", () => {
  test("is a paper cut, stern after a refusal and plain again after the next friendly answer", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.answerPreview(page, fake.PREVIEW);
    await fake.startTalk(page, PARTNER);
    const slot = page.getByTestId("talk-portrait");
    const cut = slot.getByTestId("cut-portrait");
    await expect(cut).toBeVisible();
    await expect(cut).toHaveAttribute("data-mood", "plain");
    await expect(slot.getByTestId("portrait")).toBeHidden();
    // The robe is blue and the band on the brow is red, as on the map, and the paper of the page shows through the cuts, by day and by night.
    const fills = (): Promise<string[]> =>
      cut.evaluate((svg) => ["ink", "blue", "rouge", "page"].map((paper) => getComputedStyle(svg.querySelector(`[data-paper="${paper}"]`) as Element).fill));
    const paperOfThePage = (): Promise<string> =>
      slot.evaluate((element) => {
        const probe = document.createElement("i");
        probe.style.color = "var(--paper)";
        element.append(probe);
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return colour;
      });
    const seen = await fills();
    expect(seen.slice(0, 3)).toEqual(["rgb(57, 47, 65)", "rgb(64, 91, 125)", "rgb(157, 41, 51)"]);
    expect(seen[3]).toBe(await paperOfThePage());

    await page.getByTestId("verb-entrust").click();
    await page.getByTestId("request-confirm").click();
    await say(page, REFUSED, [{ kind: "entrusted", tick: 3, npc: PARTNER, request: "material", result: "refused", reason: "needs_nod" }, applied(await lastId(page), 3)]);
    await expect(cut).toHaveAttribute("data-mood", "stern");

    await page.getByTestId("verb-ask").click();
    await page.getByTestId("topic-chip").first().click();
    await say(page, ASKED, [applied(await lastId(page), 4)]);
    await expect(cut).toHaveAttribute("data-mood", "plain");
    expect(lantern.pageErrors).toEqual([]);
  });

  test("is the figure of the map while the drawings have not come, and the talk goes on", async ({ lantern }) => {
    const page = lantern.page;
    let asked = 0;
    await page.route(/portrait-cuts-[^/]*\.js$/, (route) => {
      asked += 1;
      return route.abort();
    });
    await fake.openFirstDay(lantern);
    await fake.startTalk(page, PARTNER);
    const slot = page.getByTestId("talk-portrait");
    await expect(slot.getByTestId("portrait")).toBeVisible();
    await expect(slot.getByTestId("cut-portrait")).toHaveCount(0);
    await expect(page.getByTestId("talk-verbs")).toBeVisible();
    expect(asked).toBeGreaterThan(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});

// --- A person who has to go --------------------------------------------------------------------------

/** The person has to go: the talk is over, and they are saying so over their head. */
async function goes(page: Page, tick: number): Promise<void> {
  const player = await fake.playerOf(page);
  await say(page, PARTING, [{ kind: "talk_end", tick, npc: PARTNER, reason: "timeout" }], { player: { ...player, talk: null }, hud: { verbs: fake.FREE_VERBS } });
}

/** Whether the page holds the world. The fed town stands still on its own, so what is looked at is the page's hold and not the clock. */
const holdOn = (page: Page): Promise<boolean> => page.evaluate(() => window.__lantern.play.hold.active);
const lineTexts = (page: Page): Promise<string[]> => page.getByTestId("talk-line").allInnerTexts();

test.describe("a person who has to go", () => {
  test("leaves the sheet with what was said, and an answer that comes later goes into its place before their parting words", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.startTalk(page, PARTNER);
    await page.getByTestId("verb-ask").click();
    await page.locator('[data-testid="topic-chip"][data-id="t_rail"]').click();
    const asked = await lastId(page);

    expect(await holdOn(page)).toBe(false);

    await goes(page, 4);
    await expect(page.getByTestId("talk-gone")).toBeVisible();
    await expect(page.getByTestId("talk-gone-note")).toHaveText("Granny Li has gone");
    // The note of the task stays folded while the sheet is up, as it is in a talk.
    await expect(page.getByTestId("topbar-task")).toHaveAttribute("data-open", "false");
    await expect(page.getByTestId("talk-leaves")).toHaveCount(0);
    await expect(page.getByTestId("talk-verbs")).toHaveCount(0);
    await expect(page.locator('[data-testid="talk-strip"] .talk-foot button')).toHaveText(["Close"]);
    await expect(page.getByTestId("game-note")).toHaveCount(0);
    expect((await lineTexts(page)).at(-1)).toBe(PARTING.en);
    await expect.poll(() => holdOn(page)).toBe(true);

    await say(page, ASKED, [applied(asked, 5)]);
    await expect(page.getByTestId("talk-line")).toHaveCount(3);
    expect((await lineTexts(page)).slice(1)).toEqual([ASKED.en, PARTING.en]);
    await once(page, ASKED.en);

    // Escape does as the button does: the sheet goes, and the hold with it.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("talk-gone")).toHaveCount(0);
    await expect(page.getByTestId("topbar-task")).toHaveAttribute("data-open", "true");
    await expect.poll(() => holdOn(page)).toBe(false);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("has the sheet put away by the button, and by a talk with somebody else", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.startTalk(page, PARTNER);
    await goes(page, 4);
    await expect(page.getByTestId("request-close")).toBeFocused();
    await expect.poll(() => holdOn(page)).toBe(true);
    await page.getByTestId("request-close").click();
    await expect(page.getByTestId("talk-gone")).toHaveCount(0);
    await expect.poll(() => holdOn(page)).toBe(false);

    await fake.startTalk(page, PARTNER);
    await goes(page, 6);
    await expect(page.getByTestId("talk-gone")).toBeVisible();
    await fake.startTalk(page, "li_da");
    await expect(page.getByTestId("talk-gone")).toHaveCount(0);
    await expect(page.getByTestId("talk-strip")).toHaveAttribute("data-npc", "li_da");
    await expect.poll(() => holdOn(page)).toBe(false);
    expect(lantern.pageErrors).toEqual([]);
  });
});

// --- The keyboard ------------------------------------------------------------------------------------

/** Presses Tab until the keyboard is on the control of this test id. */
async function tabTo(page: Page, id: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press("Tab");
    if ((await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? "")) === id) return;
  }
  throw new Error(`Tab never reached ${id}`);
}

/** Whether the keyboard is somewhere on the sheet, and not lost to the page. */
const onTheSheet = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector(".talk-area")?.contains(document.activeElement) === true);

test.describe("the keyboard", () => {
  test("opens a list, chooses, says yes, puts things away with Escape and takes leave, and is never lost to the page", async ({ lantern }) => {
    const page = lantern.page;
    await fake.openFirstDay(lantern);
    await fake.recordSent(page);
    await fake.answerPreview(page, fake.PREVIEW);
    await fake.startTalk(page, PARTNER);
    const player = await fake.playerOf(page);
    await fake.feedFrame(page, { player: { ...player, talk: { ...(player.talk as Record<string, unknown>), asks_more: OTHERS } } });

    await tabTo(page, "entrust-more");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("picker-entrust")).toBeVisible();
    expect(await onTheSheet(page), "with the list open").toBe(true);
    await tabTo(page, "picker-option");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
    await expect(page.getByTestId("request-confirm")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "sending");
    expect(await onTheSheet(page), "while it is sent").toBe(true);
    await say(page, AGREED, [{ kind: "entrusted", tick: 3, npc: PARTNER, request: "material", result: "agreed" }, applied(await lastId(page), 3)]);
    await expect(page.getByTestId("request-card")).toHaveCount(0);
    expect(await onTheSheet(page), "with the answer").toBe(true);

    await tabTo(page, "talk-about");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("talk-about-panel")).toBeVisible();
    expect(await onTheSheet(page), "with About open").toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("talk-about-panel")).toHaveCount(0);
    expect(await onTheSheet(page), "after About").toBe(true);
    await tabTo(page, "verb-ask");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("topic-chips")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("topic-chips")).toHaveCount(0);
    expect(await onTheSheet(page), "after the list").toBe(true);
    await expect(page.getByTestId("talk-area")).toBeVisible();

    await tabTo(page, "verb-leave");
    await page.keyboard.press("Enter");
    expect((await fake.sentSoFar(page)).at(-1)).toMatchObject({ type: "leave" });
    await fake.feedFrame(page, { player: { ...(await fake.playerOf(page)), talk: null }, hud: { verbs: fake.FREE_VERBS } }, [applied(await lastId(page), 4), { kind: "talk_end", tick: 4, npc: PARTNER, reason: "leave" }]);
    await expect(page.getByTestId("talk-area")).toHaveCount(0);
    await expect(page.getByTestId("talk-gone")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });
});
