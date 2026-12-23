import { expect, replayInCpython, test } from "../support/fixtures.ts";
import { appliedActions, startGame, talkTo, untilHeld, untilSettled } from "../support/real.ts";

// A sentence typed in a talk on the real core in the browser host (Pyodide), with a stand-in for the model that answers each request by what it
// holds: which act a sentence means, how far its words move the person, the sentence the person adds to their answer, and their reply.

// A press that has nothing to press fails in seconds with its own name, instead of waiting out the whole test.
test.use({ actionTimeout: 20_000 });

// Three times the common pace, so that a day of the game is a minute. The map is left out: it is the heavy part of a page.
const GAME = "pace=3&map=off";
const KEY = "sk-fake-typed-3e9a41c7b60d4f21";
const PARTNER = "zhou_zhanggui";

/** A request that the rules weigh and a model judges the words of, a question, small talk that is no act, and a sentence the model fails on. */
const REQUEST = "能不能麻烦您把木料送到桥边？";
const QUESTION = "那栏杆是怎么坏的？";
const SMALL_TALK = "今天天气可真好";
const FAILS = "您家铺子近来生意怎么样";

const LINE = { zh: "这话我记下了。", en: "I will keep that in mind." };

/** What the stand-in answers to a request of the core, which it tells apart by the words of the first message. */
function model(body: Record<string, unknown>): string | number {
  const messages = (body.messages ?? []) as Array<{ role: string; content: string }>;
  const system = messages[0]?.content ?? "";
  const user = messages[1]?.content ?? "";
  if (system.includes("say which one act of the game it means")) {
    if (user.includes(REQUEST)) return JSON.stringify({ act: "entrust", id: "material", confidence: 92 });
    if (user.includes(QUESTION)) return JSON.stringify({ act: "ask", id: "t_rail", confidence: 90 });
    if (user.includes(FAILS)) return 500;
    return JSON.stringify({ act: "none" });
  }
  if (system.includes("how far one thing the Festival Manager said moves")) return JSON.stringify({ score: 8 });
  if (system.includes("adds to the answer they have just given")) return JSON.stringify({ line: LINE });
  return JSON.stringify({ acts: [], line: LINE, mood: "plain", address: "none" });
}

test.describe("a typed sentence on the real core", () => {
  test("is heard by a model, asked back on a card, sent only on yes, and the recording replays under CPython", async ({ lantern, servers }) => {
    test.setTimeout(300_000);
    const page = lantern.page;
    servers.mock.script(model);
    await startGame(lantern, GAME);
    await lantern.configure({ provider: "bailian", key: KEY, baseUrl: servers.mock.baseUrl("scripted") });
    await talkTo(page, PARTNER);
    await untilHeld(page);
    const box = page.getByTestId("typed-box");
    const card = page.getByTestId("request-card");
    const hint = page.getByTestId("typed-hint");
    const mine = page.locator('[data-testid="talk-line"][data-who="you"]');
    const theirs = page.locator('[data-testid="talk-line"][data-who="them"]');
    const acts = async (type: string): Promise<Array<Record<string, unknown>>> => (await appliedActions(lantern)).filter((action) => action.type === type);
    const say = async (words: string): Promise<void> => {
      await box.fill(words);
      await box.press("Enter");
    };

    // A request: the card says what was understood, with the words, and only the sentence has gone out.
    await say(REQUEST);
    await expect(card).toHaveAttribute("data-phase", "preview", { timeout: 30_000 });
    await expect(card).toHaveAttribute("data-offer", "material");
    await expect(card.locator("h3")).toContainText("You mean:");
    await expect(page.getByTestId("request-words")).toHaveText(REQUEST);
    expect(await acts("say")).toHaveLength(1);
    expect(await acts("entrust")).toEqual([]);

    // On yes the card goes, the words are the player's line, the answer of the rules stands, and the sentence that the model adds comes after it.
    await page.getByTestId("request-confirm").click();
    await expect(card).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId("request-result")).toHaveCount(1);
    expect((await acts("entrust"))[0]).toMatchObject({ kind: "material", words: REQUEST });
    await expect(mine.last()).toHaveText(REQUEST);
    await expect(page.getByTestId("request-wording")).toHaveText("Your words had some effect on Shopkeeper Zhou.");
    await expect(theirs.last().getByTestId("talk-tail")).toHaveText(LINE.en, { timeout: 30_000 });
    await expect(theirs.last().getByTestId("request-reply")).not.toBeEmpty();
    await expect(box).toHaveValue("");
    await untilSettled(page);

    // A question: its card, and on yes the words in the log with the reply of the model in place of the line of the rules.
    await say(QUESTION);
    await expect(card).toHaveAttribute("data-verb", "ask", { timeout: 30_000 });
    await expect(card).toHaveAttribute("data-phase", "preview");
    await page.getByTestId("request-confirm").click();
    await expect(card).toHaveCount(0, { timeout: 30_000 });
    await expect(mine.last()).toHaveText(QUESTION);
    await expect(theirs.last()).toContainText(LINE.en, { timeout: 30_000 });
    await untilSettled(page);

    // What is no act of the game, and a model that fails: no card, and the words stay in the box.
    await say(SMALL_TALK);
    await expect(hint).toHaveAttribute("data-outcome", "unclear", { timeout: 30_000 });
    await expect(card).toHaveCount(0);
    await expect(box).toHaveValue(SMALL_TALK);
    await say(FAILS);
    await expect(hint).toHaveAttribute("data-outcome", "unheard", { timeout: 30_000 });
    await expect(box).toHaveValue(FAILS);
    expect(await acts("say")).toHaveLength(4);
    expect(await acts("ask")).toHaveLength(1);

    // The words are on the tape, and what the model said with them: the game replays to the same hashes.
    const replay = await lantern.exportReplay();
    expect(replayInCpython(replay, "typed-real")).toMatchObject({ ok: true, final_hash: replay.final.hash, mismatches: [], checkpoints_missing: [] });
    expect(lantern.pageErrors).toEqual([]);
  });
});
