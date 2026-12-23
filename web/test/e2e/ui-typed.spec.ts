import type { Page } from "@playwright/test";
import { expect, type LanternPage, test } from "../support/fixtures.ts";
import * as fake from "../support/slice.ts";

// The box of a talk in which a sentence is typed, the card that asks before anything is done, and what the talk says of it, with the frames and
// the events fed as the core would send them. The page sends nothing on: what it sends is kept, and the preview of a request is answered by the test.
test.use({ map: true });

const PARTNER = "li_laotai";
const WORDS = "能不能借一下您家的竹料？";

const n = (zh: string, en: string): { zh: string; en: string } => ({ zh, en });
const ASK_PREVIEW = { version: 42, cost: 10, asks: n("向李老太打听栏杆", "Ask Granny Li about the railing"), gives: null, blockers: [], odds: null, reasons: [] };
const ANSWER = n("这事老身做不得主。", "That is not for me to settle.");
const TAIL = n("您这番话我记下了。", "I will remember that you asked.");

/** A model that the page has, as far as the page knows: nothing is configured in the host, and nothing is asked of a model. */
const giveModel = (page: Page): Promise<void> =>
  page.evaluate(() => {
    window.__lantern.client.state.model = { provider: "bailian", keys: { bailian: true } };
  });

/** The page in a talk with Granny Li, with a model unless the test says otherwise, and what it sends kept. */
async function talk(lantern: LanternPage, model = true): Promise<void> {
  const page = lantern.page;
  await fake.openFirstDay(lantern);
  await fake.recordSent(page);
  await fake.answerPreview(page, fake.PREVIEW);
  if (model) await giveModel(page);
  await fake.startTalk(page, PARTNER);
  await expect(page.getByTestId("talk-area")).toBeVisible();
}

const lastSent = async (page: Page): Promise<Record<string, unknown>> => (await fake.sentSoFar(page)).at(-1) ?? {};
const types = async (page: Page): Promise<unknown[]> => (await fake.sentSoFar(page)).map((action) => action.type);

const applied = (id: unknown): Record<string, unknown> => ({ kind: "action_ack", tick: 1, action_id: id, result: "applied", reason: null });
const meant = (id: unknown, result: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ kind: "meant", tick: 1, npc: PARTNER, say: id, result, act: null, id: null, cause: null, ...more });

/** Feeds a frame with these keys laid over the player of the frame on screen, and these events. */
async function feedPlayer(page: Page, player: Record<string, unknown>, events: unknown[] = [], more: Record<string, unknown> = {}): Promise<void> {
  await fake.feedFrame(page, { ...more, player: { ...(await fake.playerOf(page)), ...player } }, events);
}

/** Types the words and presses Enter. The `say` that went out. */
async function send(page: Page, words = WORDS): Promise<Record<string, unknown>> {
  const box = page.getByTestId("typed-box");
  await box.fill(words);
  await box.press("Enter");
  const said = await lastSent(page);
  expect(said).toMatchObject({ type: "say", words });
  return said;
}

/** Types the words, and has the core say that they meant this act. */
async function sendAndHear(page: Page, act: string, id: string | null, words = WORDS): Promise<void> {
  const said = await send(page, words);
  await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "act", { act, id })]);
}

/** The controls of these test ids that lie under something else at their middle, as the window shows them. */
const covered = (page: Page, ids: string[]): Promise<string[]> =>
  page.evaluate(
    (names) =>
      names.flatMap((name) =>
        [...document.querySelectorAll<HTMLElement>(`[data-testid="${name}"]`)]
          .filter((element) => {
            element.scrollIntoView({ block: "nearest" });
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return hit === null || !element.contains(hit);
          })
          .map(() => name),
      ),
    ids,
  );

test.describe("the box of a talk", () => {
  test("is there only in a talk with a model to ask, in both languages, and the menu says where the words go", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern, false);
    await expect(page.getByTestId("typed")).toHaveCount(0);
    await giveModel(page);
    await fake.feedFrame(page);
    const box = page.getByTestId("typed-box");
    await expect(box).toBeVisible();
    await expect(box).toHaveAttribute("placeholder", "Say something to Granny Li…");
    await expect(box).not.toBeFocused();
    await expect(page.getByTestId("typed-speak")).toHaveText("Speak");
    await lantern.setLang("zh");
    await expect(box).toHaveAttribute("placeholder", "对李老太说……");
    await expect(page.getByTestId("typed-speak")).toHaveText("开口");
    await lantern.setLang("en");
    await lantern.openMenu();
    await expect(page.getByTestId("provider-typed")).toHaveText("What you type in a talk goes to the model service you choose, and is kept in saves and replays.");
    await page.getByTestId("menu-close").click();
    await feedPlayer(page, { talk: null }, [{ kind: "talk_end", tick: 1, npc: PARTNER, reason: "leave" }]);
    await expect(page.getByTestId("typed")).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("sends on Enter and breaks the line on Shift+Enter, and the Enter of an input method does neither", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const box = page.getByTestId("typed-box");
    const speak = page.getByTestId("typed-speak");
    await expect(speak).toBeDisabled();
    await box.click();
    await page.keyboard.type("你好");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("在吗");
    await expect(box).toHaveValue("你好\n在吗");
    await box.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await box.dispatchEvent("keydown", { key: "Enter", keyCode: 229 });
    expect(await types(page)).toEqual([]);
    await expect(box).toHaveValue("你好\n在吗");
    await page.keyboard.press("Enter");
    await expect.poll(() => types(page)).toEqual(["say"]);
    expect(await lastSent(page)).toMatchObject({ words: "你好\n在吗" });
    expect(lantern.pageErrors).toEqual([]);
  });

  test("takes 200 characters, and grows to three lines and no further", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const box = page.getByTestId("typed-box");
    const height = (): Promise<number> => box.evaluate((element) => element.getBoundingClientRect().height);
    await box.fill("好");
    const one = await height();
    await box.fill("");
    await box.click();
    await page.keyboard.insertText("字".repeat(250));
    expect((await box.inputValue()).length).toBe(200);
    // The box takes its height as the page is drawn again, which is after the key.
    await expect.poll(height).toBeGreaterThan(one * 1.8);
    expect(await height()).toBeLessThanOrEqual(one * 3);
    expect(await box.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    await box.fill("好");
    await expect.poll(height).toBe(one);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("is read only while the person listens, says who does, and cannot send; while they think it takes words and cannot send them", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const box = page.getByTestId("typed-box");
    const speak = page.getByTestId("typed-speak");
    const said = await send(page);
    await expect(page.getByTestId("typed-listening")).toHaveText("Granny Li is listening…");
    await expect(box).toHaveJSProperty("readOnly", true);
    await expect(box).toBeEnabled();
    await expect(speak).toBeDisabled();
    await feedPlayer(page, { listening: PARTNER, thinking: null }, [applied(said.action_id)]);
    await expect(page.getByTestId("typed-listening")).toBeVisible();
    await expect(page.getByTestId("dialogue-line")).toHaveAttribute("data-thinking", "false");
    await feedPlayer(page, { listening: null }, [meant(said.action_id, "unclear")]);
    await expect(page.getByTestId("typed-listening")).toHaveCount(0);
    await expect(box).toHaveJSProperty("readOnly", false);
    await expect(speak).toBeEnabled();

    await feedPlayer(page, { thinking: PARTNER });
    await expect(page.getByTestId("dialogue-line")).toHaveText("Granny Li is thinking…");
    await box.fill("再等等");
    await expect(speak).toBeDisabled();
    await box.press("Enter");
    expect(await types(page)).toEqual(["say"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("says why there is no card: not understood, not heard, or a key that was not taken, and keeps the words", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const box = page.getByTestId("typed-box");
    const hint = page.getByTestId("typed-hint");
    let said = await send(page);
    await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "unclear")]);
    await expect(hint).toHaveAttribute("data-outcome", "unclear");
    await expect(hint).toHaveText("Granny Li didn't follow. Put it another way, or use the buttons below.");
    await expect(box).toHaveValue(WORDS);
    await box.fill(`${WORDS}嗯`);
    await expect(hint).toHaveCount(0);

    said = await send(page);
    await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "unheard", { cause: "timeout" })]);
    await expect(hint).toHaveAttribute("data-outcome", "unheard");
    await expect(hint).toHaveText("Granny Li didn't catch that. Say it again, or use the buttons below.");
    await lantern.setLang("zh");
    await expect(hint).toHaveText("李老太没听清。请再说一遍，或者点下面的按钮。");
    await lantern.setLang("en");

    said = await send(page, `${WORDS}行吗`);
    await page.evaluate(() => {
      const client = window.__lantern.client as unknown as { onMessage(message: unknown): void };
      const record = { id: "r9-0", tick: 9, category: "intent", asked: "cheap", tier: "cheap", reason: null, model: null, hold: null, status: "error", code: "http_401", latency_ms: 12, usage: null, cost: null, settled: null, late: false, voided: null };
      client.onMessage({ type: "model-calls", replace: false, calls: [record] });
    });
    await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "unheard", { cause: "error" })]);
    await expect(hint).toHaveAttribute("data-outcome", "unheard");
    await expect(hint).toHaveText("The model service did not accept the key. Check it in the menu, or use the buttons below.");
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the card of a typed sentence", () => {
  test("says what was understood with the player's words, for a request, a question and taking leave, and sends on yes only", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const card = page.getByTestId("request-card");
    const confirm = page.getByTestId("request-confirm");

    await sendAndHear(page, "entrust", "ask_bamboo");
    await expect(card).toHaveAttribute("data-phase", "preview");
    await expect(card).toHaveAttribute("data-typed", "true");
    await expect(card.locator("h3")).toHaveText("You mean: ask Granny Li to bring the bamboo to the bridge");
    await expect(page.getByTestId("request-words")).toHaveText(WORDS);
    await expect(page.getByTestId("request-odds")).toBeVisible();
    await expect(page.getByTestId("request-blocker")).toHaveCount(1);
    await expect(confirm).toHaveText("Say it");
    await expect(confirm).toBeFocused();
    await expect(page.getByTestId("request-cancel")).toHaveText("Reword");
    // The box is put away while the card asks.
    await expect(page.getByTestId("typed")).toHaveCount(0);
    expect(await fake.previewsAsked(page)).toEqual([{ verb: "entrust", npc: PARTNER, kind: "material" }]);
    expect(await types(page)).toEqual(["say"]);
    await confirm.click();
    await expect(card).toHaveAttribute("data-phase", "sending");
    await expect(page.getByTestId("request-words")).toHaveText(WORDS);
    expect(await lastSent(page)).toMatchObject({ type: "entrust", kind: "material", version: 42, words: WORDS });
    await fake.feedFrame(page, {}, [{ kind: "entrusted", tick: 1, npc: PARTNER, result: "agreed" }, applied((await lastSent(page)).action_id)]);
    // The answer goes into the log and the card goes: the box is back and empty.
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId("request-result")).toHaveAttribute("data-ok", "true");
    await expect(page.getByTestId("typed-box")).toHaveValue("");

    await fake.answerPreview(page, ASK_PREVIEW);
    await sendAndHear(page, "ask", "t_rail", "栏杆是怎么坏的？");
    await expect(card.locator("h3")).toHaveText("You mean: ask Granny Li about the railing");
    await expect(page.getByTestId("request-asks")).toHaveCount(0);
    await expect(page.getByTestId("request-odds")).toHaveCount(0);
    await confirm.click();
    expect(await lastSent(page)).toMatchObject({ type: "ask", topic: "t_rail", version: 42, words: "栏杆是怎么坏的？" });
    await fake.feedFrame(page, {}, [applied((await lastSent(page)).action_id)]);
    await expect(card).toHaveCount(0);

    await sendAndHear(page, "leave", null, "我先走了");
    await expect(card.locator("h3")).toHaveText("You mean: take your leave");
    await expect(page.getByTestId("request-words")).toHaveText("我先走了");
    expect(await fake.previewsAsked(page)).toHaveLength(1);
    await confirm.click();
    expect(await lastSent(page)).toEqual({ type: "leave", action_id: expect.any(String) });
    await expect(card).toHaveCount(0);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("goes back to the words on Escape or Reword, and the Enter that sent the sentence does not say it", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const box = page.getByTestId("typed-box");
    const card = page.getByTestId("request-card");
    const confirm = page.getByTestId("request-confirm");
    const caret = (): Promise<[number, number]> => box.evaluate((element: HTMLTextAreaElement) => [element.selectionStart, element.value.length]);

    await box.fill(WORDS);
    await box.click();
    await page.keyboard.down("Enter");
    const said = await lastSent(page);
    await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "act", { act: "entrust", id: "ask_bamboo" })]);
    await expect(confirm).toBeFocused();
    // Held down, the key repeats on the button, which does not say it.
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(card).toHaveAttribute("data-phase", "preview");
    expect(await types(page)).toEqual(["say"]);

    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(box).toBeFocused();
    await expect(box).toHaveValue(WORDS);
    expect(await caret()).toEqual([WORDS.length, WORDS.length]);

    await sendAndHear(page, "entrust", "ask_bamboo");
    await page.getByTestId("request-cancel").click();
    await expect(card).toHaveCount(0);
    await expect(box).toBeFocused();
    await expect(box).toHaveValue(WORDS);

    // A press of its own says it.
    await sendAndHear(page, "entrust", "ask_bamboo");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(card).toHaveAttribute("data-phase", "sending");
    expect(lantern.pageErrors).toEqual([]);
  });
});

test.describe("the talk of a typed request", () => {
  /** A request typed and confirmed, taken by the core with the answer of the rules over her head, while a model writes what she adds. */
  async function asked(page: Page, wording: number): Promise<string> {
    await sendAndHear(page, "entrust", "ask_bamboo");
    await page.getByTestId("request-confirm").click();
    const id = String((await lastSent(page)).action_id);
    await feedPlayer(page, { thinking: PARTNER }, [{ kind: "entrusted", tick: 1, npc: PARTNER, result: "agreed", wording }, applied(id)], { bubbles: [{ npc: PARTNER, until: 99999, text: ANSWER }] });
    return id;
  }

  test("has the player's words and the answer, with the sentence added after it on a line of its own, and says how the words landed", async ({ lantern }) => {
    const page = lantern.page;
    await talk(lantern);
    const mine = page.locator('[data-testid="talk-line"][data-who="you"]');
    const theirs = page.locator('[data-testid="talk-line"][data-who="them"]');
    const wording = page.getByTestId("request-wording");

    let id = await asked(page, 4);
    await expect(mine.last()).toHaveText(WORDS);
    await expect(theirs.last()).toHaveText(ANSWER.en);
    await expect(page.getByTestId("talk-tail")).toHaveCount(0);
    await expect(wording).toHaveText("Your words had some effect on Granny Li.");
    const both = n(`${ANSWER.zh}${TAIL.zh}`, `${ANSWER.en} ${TAIL.en}`);
    await feedPlayer(page, { thinking: null }, [{ kind: "answered", tick: 2, npc: PARTNER, verb: "entrust", result: "line", by: "model", cause: "", claims: [], entries: [], action: id, tail: TAIL }], { bubbles: [{ npc: PARTNER, until: 99999, text: both }] });
    await expect(page.getByTestId("talk-tail")).toHaveText(TAIL.en);
    await expect(theirs.last()).toHaveText(both.en, { useInnerText: true });
    await expect(page.getByTestId("request-reply")).toHaveText(ANSWER.en);
    const boxes = await theirs.last().evaluate((line) => [line.getBoundingClientRect().top, line.querySelector('[data-testid="talk-tail"]')?.getBoundingClientRect().top ?? 0]);
    expect(boxes[1]).toBeGreaterThan(boxes[0] ?? 0);

    id = await asked(page, -3);
    // Each result keeps its own line in the log, with how its words landed.
    await expect(wording).toHaveCount(2);
    await expect(wording.last()).toHaveText("Your words did not sit well with Granny Li.");
    await lantern.setLang("zh");
    await expect(wording.last()).toHaveText("这番话让李老太不太高兴。");
    await lantern.setLang("en");
    // Nothing is added to the last one, and the next can be typed once nobody is thinking.
    await feedPlayer(page, { thinking: null });
    await asked(page, 0);
    await expect(page.getByTestId("request-result")).toHaveCount(3);
    await expect(wording).toHaveCount(2);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("has its card in view under the open note of the task while it asks, and the answer in the log after", async ({ lantern }) => {
    const page = lantern.page;
    await page.setViewportSize({ width: 1200, height: 820 });
    await talk(lantern);
    const slip = page.getByTestId("topbar-task");
    if ((await slip.getAttribute("data-open")) !== "true") await page.getByTestId("slip-head").click();
    await expect(slip).toHaveAttribute("data-open", "true");
    const inView = async (ids: string[]): Promise<void> => {
      for (const id of ids) await expect(page.getByTestId(id), id).toBeInViewport({ ratio: 0.9 });
    };
    await sendAndHear(page, "entrust", "ask_bamboo");
    await expect(page.getByTestId("request-card")).toHaveAttribute("data-phase", "preview");
    await inView(["request-words", "request-blocker", "request-confirm", "request-cancel"]);
    await page.getByTestId("request-confirm").click();
    const id = String((await lastSent(page)).action_id);
    const both = n(`${ANSWER.zh}${TAIL.zh}`, `${ANSWER.en} ${TAIL.en}`);
    await feedPlayer(page, { thinking: null }, [{ kind: "entrusted", tick: 1, npc: PARTNER, result: "agreed", wording: 4 }, applied(id), { kind: "answered", tick: 2, npc: PARTNER, verb: "entrust", result: "line", by: "model", cause: "", claims: [], entries: [], action: id, tail: TAIL }], { bubbles: [{ npc: PARTNER, until: 99999, text: both }] });
    await expect(page.getByTestId("request-card")).toHaveCount(0);
    await inView(["request-result", "request-reply", "talk-tail", "typed-box"]);
    expect(lantern.pageErrors).toEqual([]);
  });

  test("fits a window of 1200 by 600, with nothing over a control, in both languages and in the dark", async ({ lantern }) => {
    const page = lantern.page;
    await page.setViewportSize({ width: 1200, height: 600 });
    await talk(lantern);
    const said = await send(page, "请您帮个忙，把竹料送到桥边，钱的事好商量，改日我再登门道谢。".repeat(3));
    await fake.feedFrame(page, {}, [applied(said.action_id), meant(said.action_id, "unclear")]);
    for (const theme of ["light", "dark"] as const) {
      await lantern.setTheme(theme);
      for (const lang of ["en", "zh"] as const) {
        await lantern.setLang(lang);
        const where = `${theme} ${lang}`;
        await expect(page.getByTestId("typed-hint")).toBeVisible();
        expect(await fake.fitsWidth(page), where).toBe(true);
        expect(await fake.overflows(page, '[data-testid="typed"]'), where).toBe(false);
        expect(await covered(page, ["typed-box", "typed-speak", "verb-ask", "verb-entrust", "verb-tell", "verb-leave"]), where).toEqual([]);
        expect(await fake.contrast(page, '[data-testid="typed-box"]'), where).toBeGreaterThan(4.5);
        expect(await fake.contrast(page, '[data-testid="typed-hint"]'), where).toBeGreaterThan(4.5);
      }
    }

    await sendAndHear(page, "entrust", "ask_bamboo", "能不能帮个忙，把竹料送到桥边？".repeat(6));
    const card = page.getByTestId("request-card");
    await expect(card).toHaveAttribute("data-phase", "preview");
    for (const theme of ["dark", "light"] as const) {
      await lantern.setTheme(theme);
      for (const lang of ["zh", "en"] as const) {
        await lantern.setLang(lang);
        const where = `${theme} ${lang}`;
        await expect(card, where).toBeInViewport({ ratio: 0.9 });
        // The answers to the card are in view as it stands, without a scroll.
        for (const id of ["request-confirm", "request-cancel"]) await expect(page.getByTestId(id), `${where} ${id}`).toBeInViewport({ ratio: 0.9 });
        expect(await fake.fitsWidth(page), where).toBe(true);
        expect(await covered(page, ["request-confirm", "request-cancel", "verb-leave"]), where).toEqual([]);
      }
    }
    expect(lantern.pageErrors).toEqual([]);
  });
});
