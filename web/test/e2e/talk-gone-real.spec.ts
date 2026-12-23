import { expect, test } from "../support/fixtures.ts";
import { askByTag, clockOf, openTopic, startGame, talkTo, untilHeld } from "../support/real.ts";

// A person who has to go, on the real core: what was said stays on the sheet until the player puts it away, and the world waits for that.

// A press that has nothing to press fails in seconds with its own name, instead of waiting out the whole test.
test.use({ actionTimeout: 20_000 });

// Three times the common pace, so that a day of the game is a minute. The map is left out: it is the heavy part of a page.
const GAME = "pace=3&map=off";

/** The two ways Granny Li has of saying that she has to go. */
const PARTING = /^(?:It's getting on\. I have to go\.|We'll leave it there\. I have to get home\.)$/;

test("a question that runs past the hour the person has to go: the answer and their parting words are on the sheet, the clock stands, and OK lets it go", async ({ lantern }) => {
  test.setTimeout(300_000);
  const page = lantern.page;
  await startGame(lantern, GAME);
  await talkTo(page, "li_laotai");
  await untilHeld(page);
  // Ask, ten minutes each, until the next question would run to the hour she has to go.
  const topics = ["zhou_erlang", "li_er", "li_da", "p_bridge"];
  for (let i = 0; i < 48 && (await page.getByTestId("late-ask").count()) === 0; i++) {
    const topic = topics[i % topics.length] ?? "li_er";
    expect(await askByTag(page, topic), `the tag of ${topic}`).toBe(true);
    await untilHeld(page);
  }
  await expect(page.getByTestId("late-ask")).toHaveText("Granny Li will have to go once this is said");
  const lines = page.getByTestId("talk-line");
  const before = await lines.count();

  expect(await openTopic(page, "li_er")).toBe(true);
  await page.locator('[data-testid="topic-chip"][data-id="li_er"]').click();
  await expect(page.getByTestId("talk-gone")).toBeVisible();
  await expect(page.getByTestId("talk-gone-note")).toHaveText("Granny Li has gone");
  // The question, her answer, and then her parting words, which are the last line of the sheet.
  await expect(lines).toHaveCount(before + 3);
  await expect(lines.nth(before)).toHaveAttribute("data-who", "you");
  await expect(lines.nth(before + 1)).toHaveAttribute("data-who", "them");
  await expect(lines.nth(before + 1)).not.toHaveText(PARTING);
  await expect(lines.nth(before + 2)).toHaveText(PARTING);
  await expect(lines.nth(before + 2)).toBeInViewport({ ratio: 0.9 });
  await expect(lines.nth(before + 1)).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByTestId("game-note")).toHaveCount(0);

  // The world waits while the sheet is there.
  await expect(page.getByTestId("status")).toHaveText("Time paused");
  const stood = await clockOf(page);
  await page.waitForTimeout(2_000);
  expect(await clockOf(page)).toEqual(stood);

  await page.getByTestId("request-close").click();
  await expect(page.getByTestId("talk-gone")).toHaveCount(0);
  await expect(page.getByTestId("status")).toHaveText("running");
  await expect.poll(async () => (await clockOf(page)).minutes).toBeGreaterThan(stood.minutes);
  expect(lantern.pageErrors).toEqual([]);
});
