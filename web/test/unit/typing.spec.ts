/**
 * A sentence typed in a talk, on the player's side (Node, no browser): what goes to the core, the card of the act that the core says it
 * means, what happens to the box, the lines of the talk, the result card, who the strip says is thinking, and whether there is a model
 * to ask. The core is a stand-in: the test feeds the frames and the events it would send.
 */
import { expect, test } from "@playwright/test";
import { HostClient } from "../../src/page/client.ts";
import { Play, THINKING_DELAY_MS, type TalkLine } from "../../src/page/play.ts";
import { meantOffer, readMeant, sentWords, wordingOf } from "../../src/page/typing.ts";
import type { CoreEvent, Frame, PageToHost, ReadyInfo } from "../../src/shared/protocol.ts";
import { FakeClient, feedFrame, frameAt, resetTicks } from "../support/fake-client.ts";
import * as fake from "../support/slice.ts";

const PARTNER = "zhou_zhanggui";
const SCENE = {
  scenario: "bridge",
  name: { zh: "澄溪镇", en: "Chengxi Town" },
  width: 40,
  height: 20,
  layers: { terrain: { rows: [], legend: [] }, buildings: [], barriers: [] },
  places: [],
  cast: [{ id: PARTNER, zh: "周掌柜", en: "Shopkeeper Zhou", role: { zh: "周家掌柜", en: "Shopkeeper" }, token: { zh: "周", en: "Z" }, family: "fam_zhou", home: null, work: null }],
  items: [],
  player: { id: "player", zh: "总管", en: "Festival Manager", role: { zh: "灯会总管", en: "Manager" }, token: { zh: "总", en: "M" }, start: [10, 10], things: [] },
};

/** What the person says at once, and what the model says for them afterwards. */
const SAID = { zh: "有这回事。", en: "That is so." };
const LATER = { zh: "我记得清楚，栏杆是昨晚坏的。", en: "I remember it well: the railing broke last night." };
const RAILING = { zh: "栏杆", en: "Stone Bridge Railing" };
/** The request put forward to this person in these frames. */
const BAMBOO = { id: "ask_bamboo", name: { zh: "请李老太把竹料送到桥边", en: "Ask Granny Li to bring the bamboo to the bridge" }, body: { kind: "material" } };

/** A client that answers every preview with what the test set, and keeps what it was asked. */
class Client extends FakeClient {
  readonly asked: Array<Record<string, unknown>> = [];
  answer: unknown = fake.PREVIEW;
  override call<T>(call: Record<string, unknown>): Promise<T> {
    this.asked.push(call);
    return this.answer instanceof Error ? Promise.reject(this.answer) : Promise.resolve(this.answer as T);
  }
}

const settle = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));

interface Look {
  /** Set in `player` over that of a talk with the partner. */
  player?: Record<string, unknown>;
  hud?: Record<string, unknown>;
  /** The line over the partner's head. */
  says?: { zh: string; en: string };
  /** No talk is on. */
  alone?: boolean;
}

/** A frame of the first morning, in a talk with the partner unless `alone`. */
function frame({ player = {}, hud = {}, says, alone = false }: Look = {}): Frame {
  return frameAt(1, 9, 0, {
    player: { x: 10, y: 10, activity: "rest", look: [], ...fake.playerInTalk(null, PARTNER), ...(alone ? { talk: null, offers: {}, topics: [] } : {}), ...player },
    hud: { verbs: fake.TALK_VERBS, stage: 0, cloud: true, local: false, ...hud },
    notebook: fake.notebook(),
    bubbles: says === undefined ? [] : [{ npc: PARTNER, until: 99_999, text: says }],
  });
}

const TALK_STARTS: CoreEvent = { kind: "talk_start", tick: 0, npc: PARTNER, leaves_at: { hour: 15, minute: 30 } };
const ack = (id: unknown, result: "applied" | "rejected", reason: string | null = null): CoreEvent => ({ kind: "action_ack", tick: 1, action_id: String(id), result, reason });
const meant = (say: string, result: string, more: Record<string, unknown> = {}): CoreEvent => ({ kind: "meant", tick: 1, npc: PARTNER, say, result, act: null, id: null, cause: null, ...more });
const answered = (action: string | null, more: Record<string, unknown> = {}): CoreEvent => ({
  kind: "answered",
  tick: 1,
  npc: PARTNER,
  verb: "ask",
  result: "line",
  by: "cheap",
  cause: null,
  claims: [],
  entries: [],
  ...(action === null ? {} : { action }),
  ...more,
});

function setup(hasModel = true): { client: Client; play: Play } {
  resetTicks();
  const client = new Client();
  client.hasModel = hasModel;
  client.state.scene = SCENE;
  const play = new Play(client.host);
  feedFrame(client, frame(), [TALK_STARTS]);
  return { client, play };
}

/** Types the words and sends them. The id of the `say` that went out. */
function say(client: Client, play: Play, words = "栏杆是谁弄坏的？"): string {
  play.flows.type(PARTNER, words);
  play.flows.speak();
  expect(client.last.type).toBe("say");
  return String(client.last.action_id);
}

/** A sentence that the core heard as this act of the game, with the card of it on show. */
async function heard(act = "entrust", id: string | null = "ask_bamboo", words = "帮忙送竹料吧") {
  const { client, play } = setup();
  const said = say(client, play, words);
  feedFrame(client, frame(), [ack(said, "applied"), meant(said, "act", { act, id })]);
  await settle();
  return { client, play, said };
}

/** The card of a sentence, confirmed. `sent` is the id of the action that went out. */
async function confirmed(act = "entrust", id: string | null = "ask_bamboo", words = "帮忙送竹料吧") {
  const { client, play } = await heard(act, id, words);
  play.flows.confirm();
  return { client, play, sent: String(client.last.action_id) };
}

const lines = (play: Play): TalkLine[] => play.state.talk?.lines ?? [];
const theirs = (play: Play) => lines(play).filter((line) => line.who === "them");

test.describe("a typed sentence", () => {
  test("goes to the core without the blanks at its ends, and nothing else is sent or asked until it has an answer", () => {
    const { client, play } = setup();
    const said = say(client, play, "  周家二郎在哪？ ");
    expect(client.last).toEqual({ type: "say", words: "周家二郎在哪？", action_id: said });
    expect(play.flows.state.typing).toMatchObject({ npc: PARTNER, draft: "  周家二郎在哪？ ", waiting: said, outcome: null });
    expect(play.flows.state.request).toBeNull();
    expect(client.sent).toHaveLength(1);
    expect(client.asked).toEqual([]);
  });

  const ACTS = [
    { act: "ask", id: "t_rail", body: { topic: "t_rail" } },
    { act: "ask_source", id: "n_clerk", body: { entry: "n_clerk" } },
    { act: "tell", id: "n_clerk:as_seen", body: { entry: "n_clerk", how: "as_seen" } },
    { act: "entrust", id: "ask_bamboo", body: { kind: "material" } },
    { act: "promise", id: "give_lamp", body: { op: "make", what: "role", item: "t_honor_light", due: 3 } },
  ];

  for (const { act, id, body } of ACTS) {
    test(`that means ${act} makes its card, and ${act} is sent with the words only when the player says yes`, async () => {
      const { client, play } = setup();
      const said = say(client, play, "周家二郎在哪？");
      feedFrame(client, frame(), [ack(said, "applied"), meant(said, "act", { act, id })]);
      // The card waits for its preview.
      expect(play.flows.state.request).toMatchObject({ phase: "loading", verb: act, words: "周家二郎在哪？" });
      expect(play.flows.state.typing).toMatchObject({ waiting: null, outcome: null });
      await settle();
      expect(play.flows.state.request).toMatchObject({ phase: "preview", verb: act, words: "周家二郎在哪？", offer: { id, body } });
      expect(client.asked).toEqual([{ op: "preview", action: { verb: act, npc: PARTNER, ...body } }]);
      expect(client.sent).toHaveLength(1);
      play.flows.confirm();
      expect(client.last).toEqual({ type: act, action_id: expect.any(String), version: 42, words: "周家二郎在哪？", ...body });
      expect(client.sent).toHaveLength(2);
      // A question is marked as asked, as one picked from the list of topics is.
      expect([...play.flows.askedOf(PARTNER)]).toEqual(act === "ask" ? [id] : []);
    });
  }

  test("is the same when the core says what it meant in a later frame, while the person is listening", async () => {
    const { client, play } = setup();
    const said = say(client, play);
    feedFrame(client, frame({ player: { listening: PARTNER } }), [ack(said, "applied")]);
    feedFrame(client, frame({ player: { listening: PARTNER } }));
    expect(play.flows.state.typing?.waiting).toBe(said);
    feedFrame(client, frame(), [meant(said, "act", { act: "ask", id: "t_rail" })]);
    await settle();
    expect(play.flows.state.request).toMatchObject({ phase: "preview", verb: "ask" });
  });

  test("of the promise that the person waits for goes on to their request, as saying yes to them does, and is not made by itself", async () => {
    const talk = fake.playerInTalk(null, PARTNER).talk as Record<string, unknown>;
    const wants = {
      key: `${PARTNER}|material|`,
      token: "572e6130",
      asks: BAMBOO.name,
      request: { id: BAMBOO.id, label: BAMBOO.name, body: BAMBOO.body, status: "refused" },
      offer: { id: "give_lamp", label: { zh: "许李老太点主灯的体面差事", en: "Promise Granny Li the honour of lighting the main lantern" }, body: ACTS[4]?.body },
    };
    const promise = async (waited: Record<string, unknown>) => {
      const { client, play } = setup();
      const said = say(client, play, "灯由您来点");
      feedFrame(client, frame({ player: { talk: { ...talk, wants: waited } } }), [ack(said, "applied"), meant(said, "act", { act: "promise", id: "give_lamp" })]);
      await settle();
      return { client, play };
    };
    const one = await promise(wants);
    expect(one.play.flows.state.request).toMatchObject({ phase: "preview", verb: "promise", follow: { id: BAMBOO.id, body: BAMBOO.body } });
    expect(one.play.flows.state.request).not.toHaveProperty("auto", true);
    expect(one.client.sent).toHaveLength(1);
    // Once the promise is made, the request that was turned down is offered again.
    one.play.flows.confirm();
    feedFrame(one.client, frame(), [ack(one.client.last.action_id, "applied")]);
    expect(one.play.flows.state.request).toMatchObject({ phase: "result", verb: "promise", follow: { id: BAMBOO.id } });
    // A promise of another thing than the one they wait for has nothing to follow.
    const other = await promise({ ...wants, offer: { ...wants.offer, id: "give_other" } });
    expect(other.play.flows.state.request).not.toHaveProperty("follow");
  });

  test("of a gift opens the list of the small things and empties the box, or says why no gift can be given now and keeps the words", () => {
    const { client, play } = setup();
    let said = say(client, play, "这个送你");
    feedFrame(client, frame(), [ack(said, "applied"), meant(said, "act", { act: "gift" })]);
    expect(play.flows.takeSuggestion(PARTNER)).toBe("gift");
    expect(play.flows.state.typing).toMatchObject({ draft: "", waiting: null });
    expect(play.flows.state.request).toBeNull();

    said = say(client, play, "这个送你");
    feedFrame(client, frame({ hud: { verbs: fake.TALK_VERBS.filter((verb) => verb !== "gift") } }), [ack(said, "applied"), meant(said, "act", { act: "gift" })]);
    expect(play.flows.takeSuggestion(PARTNER)).toBe("gift_off");
    expect(play.flows.state.typing).toMatchObject({ draft: "这个送你", waiting: null, outcome: null });
    expect(client.sent).toHaveLength(2);
  });

  test("of taking leave has no preview, and sends the plain action without the words", async () => {
    const { client, play } = await heard("leave", null, "我先走了");
    expect(play.flows.state.request).toMatchObject({ phase: "preview", verb: "leave", preview: null, words: "我先走了" });
    expect(client.asked).toEqual([]);
    expect(client.sent).toHaveLength(1);
    play.flows.confirm();
    expect(client.last).toEqual({ type: "leave", action_id: expect.any(String) });
    expect(play.flows.state.request).toBeNull();
  });

  const NO_CARD: Array<{ what: string; result: string; more: Record<string, unknown>; outcome: "unclear" | "unheard" }> = [
    { what: "was not understood", result: "unclear", more: {}, outcome: "unclear" },
    { what: "was not heard", result: "unheard", more: { cause: "timeout" }, outcome: "unheard" },
    { what: "names a topic that the frame does not have", result: "act", more: { act: "ask", id: "t_nothing" }, outcome: "unclear" },
    { what: "names nothing to tell", result: "act", more: { act: "tell", id: null }, outcome: "unclear" },
    { what: "means an act the page does not know", result: "act", more: { act: "dance" }, outcome: "unclear" },
  ];

  for (const { what, result, more, outcome } of NO_CARD) {
    test(`that ${what} has no card, and the box says so and keeps the words`, () => {
      const { client, play } = setup();
      const said = say(client, play, "你今天好吗");
      feedFrame(client, frame(), [ack(said, "applied"), meant(said, result, more)]);
      expect(play.flows.state.request).toBeNull();
      expect(play.flows.state.typing).toMatchObject({ draft: "你今天好吗", waiting: null, outcome });
      expect(client.sent).toHaveLength(1);
      expect(client.asked).toEqual([]);
      // The hint stays while the words do, and goes when they are changed.
      play.flows.type(PARTNER, "你今天好吗");
      expect(play.flows.state.typing?.outcome).toBe(outcome);
      play.flows.type(PARTNER, "你今天好吗？");
      expect(play.flows.state.typing?.outcome).toBeNull();
    });
  }

  test("that no one waits for is ignored", () => {
    const { client, play } = setup();
    const said = say(client, play);
    feedFrame(client, frame({ player: { listening: PARTNER } }), [ack(said, "applied"), meant("another", "act", { act: "ask", id: "t_rail" })]);
    expect(play.flows.state.request).toBeNull();
    expect(play.flows.state.typing).toMatchObject({ waiting: said, outcome: null });
    expect(client.asked).toEqual([]);
  });

  test("whose card cannot have a preview was not heard, and there is no card to try again from", async () => {
    const { client, play } = setup();
    client.answer = new Error("no preview");
    const said = say(client, play, "问问栏杆");
    feedFrame(client, frame(), [ack(said, "applied"), meant(said, "act", { act: "ask", id: "t_rail" })]);
    await settle();
    expect(play.flows.state.request).toBeNull();
    expect(play.flows.state.typing).toMatchObject({ draft: "问问栏杆", waiting: null, outcome: "unheard" });
  });

  test("that the core took and nobody is listening to any more was not heard", () => {
    const { client, play } = setup();
    const said = say(client, play);
    feedFrame(client, frame({ player: { listening: PARTNER } }), [ack(said, "applied")]);
    feedFrame(client, frame({ player: { listening: PARTNER } }));
    expect(play.flows.state.typing?.waiting).toBe(said);
    feedFrame(client, frame());
    expect(play.flows.state.typing).toMatchObject({ draft: "栏杆是谁弄坏的？", waiting: null, outcome: "unheard" });
  });

  test("that the core turns down was not heard, and nothing is said over the map", () => {
    const { client, play } = setup();
    const said = say(client, play);
    feedFrame(client, frame(), [ack(said, "rejected", "waiting")]);
    expect(play.flows.state.typing).toMatchObject({ waiting: null, outcome: "unheard" });
    expect(play.state.notes).toEqual([]);
  });

  test("is forgotten when a button is used while it waits, and what was typed stays", async () => {
    const { client, play } = setup();
    const said = say(client, play, "问问栏杆");
    play.ask("t_rail", RAILING);
    expect(play.flows.state.typing).toMatchObject({ draft: "问问栏杆", waiting: null, outcome: null });
    feedFrame(client, frame(), [ack(said, "applied"), meant(said, "act", { act: "tell", id: "n_clerk:faithful" })]);
    await settle();
    expect(play.flows.state.request).toBeNull();

    // A button that opens a card does the same, and the late answer does not take its place.
    const again = say(client, play, "问问栏杆");
    play.flows.begin("entrust", PARTNER, BAMBOO);
    expect(play.flows.state.typing?.waiting).toBeNull();
    feedFrame(client, frame(), [ack(again, "applied"), meant(again, "unclear")]);
    await settle();
    expect(play.flows.state.request).toMatchObject({ phase: "preview", verb: "entrust" });
    expect(play.flows.state.request).not.toHaveProperty("words");
    expect(play.flows.state.typing).toMatchObject({ draft: "问问栏杆", outcome: null });
  });

  test("does not go out while it is blank, while one waits, while a person listens or thinks, or while minutes are being paid for", () => {
    const { client, play } = setup();
    play.flows.speak();
    play.flows.type(PARTNER, "  \n ");
    play.flows.speak();
    expect(client.sent).toEqual([]);
    say(client, play);
    play.flows.speak();
    expect(client.sent).toHaveLength(1);

    for (const player of [{ listening: PARTNER }, { thinking: PARTNER }]) {
      const other = setup();
      feedFrame(other.client, frame({ player }));
      other.play.flows.type(PARTNER, "你好");
      other.play.flows.speak();
      expect(other.client.sent).toEqual([]);
    }
    const owing = setup();
    owing.client.state.rate = [20, 1];
    owing.play.flows.type(PARTNER, "你好");
    owing.play.flows.speak();
    expect(owing.client.sent).toEqual([]);
  });

  test("puts away a card that a button opened, but not one that has been sent", async () => {
    const one = setup();
    one.play.flows.begin("entrust", PARTNER, BAMBOO);
    await settle();
    say(one.client, one.play);
    expect(one.play.flows.state.request).toBeNull();

    const two = setup();
    two.play.flows.begin("entrust", PARTNER, BAMBOO);
    await settle();
    two.play.flows.confirm();
    say(two.client, two.play);
    expect(two.play.flows.state.request?.phase).toBe("sending");
  });
});

test.describe("the words in the box", () => {
  test("are gone when the core has taken the action that they became, and are in the result card", async () => {
    const { client, play, sent } = await confirmed();
    expect(play.flows.state.typing?.draft).toBe("帮忙送竹料吧");
    feedFrame(client, frame(), [ack(sent, "applied")]);
    expect(play.flows.state.typing?.draft).toBe("");
    expect(play.flows.state.request).toMatchObject({ phase: "result", ok: true, actionId: sent, words: "帮忙送竹料吧", wording: null });
  });

  test("are gone when the person answered them with a no", async () => {
    const { client, play, sent } = await confirmed();
    feedFrame(client, frame(), [{ kind: "replied", tick: 1, npc: PARTNER }, ack(sent, "rejected", "refused")]);
    expect(play.flows.state.typing?.draft).toBe("");
    expect(play.flows.state.request).toMatchObject({ phase: "result", ok: false, reason: "refused" });
  });

  test("stay when the core turns the action down for another reason, and the card says why", async () => {
    const { client, play, sent } = await confirmed();
    feedFrame(client, frame(), [ack(sent, "rejected", "empty")]);
    expect(play.flows.state.typing?.draft).toBe("帮忙送竹料吧");
    expect(play.flows.state.request).toMatchObject({ phase: "result", ok: false, reason: "empty", words: "帮忙送竹料吧" });
    expect(play.state.notes).toEqual([]);
  });

  test("have no result card for a question or a thing told: the card goes, and a refusal is said as for a button", async () => {
    const applied = await confirmed("ask", "t_rail", "问问栏杆");
    feedFrame(applied.client, frame(), [ack(applied.sent, "applied")]);
    expect(applied.play.flows.state.request).toBeNull();
    expect(applied.play.flows.state.typing?.draft).toBe("");

    const rejected = await confirmed("tell", "n_clerk:faithful", "告诉你件事");
    feedFrame(rejected.client, frame(), [ack(rejected.sent, "rejected", "far")]);
    expect(rejected.play.flows.state.request).toBeNull();
    expect(rejected.play.flows.state.typing?.draft).toBe("告诉你件事");
    expect(rejected.play.state.notes.map((note) => [note.kind, note.reason])).toEqual([["refused", "far"]]);
  });

  test("stay on Reword, which takes the card away and asks for the caret once", async () => {
    const { client, play } = await heard();
    play.flows.reword();
    expect(play.flows.state.request).toBeNull();
    expect(play.flows.state.typing?.draft).toBe("帮忙送竹料吧");
    expect(play.flows.takeCaret()).toBe(true);
    expect(play.flows.takeCaret()).toBe(false);
    expect(client.sent).toHaveLength(1);
  });

  test("go with the card to a new preview when the state has moved on", async () => {
    const { client, play, sent } = await confirmed();
    client.answer = { ...fake.PREVIEW, version: 77 };
    feedFrame(client, frame(), [ack(sent, "rejected", "stale")]);
    expect(play.flows.state.request).toMatchObject({ phase: "loading", stale: true, words: "帮忙送竹料吧" });
    await settle();
    expect(play.flows.state.request).toMatchObject({ phase: "preview", stale: true, words: "帮忙送竹料吧" });
    play.flows.confirm();
    expect(client.last).toMatchObject({ type: "entrust", version: 77, words: "帮忙送竹料吧" });
  });

  test("and the card are dropped when the talk ends or the partner changes, and a late answer is ignored", async () => {
    const ended = await heard();
    feedFrame(ended.client, frame({ alone: true }));
    expect(ended.play.flows.state.request).toBeNull();
    expect(ended.play.flows.state.typing).toBeNull();

    const moved = await heard();
    feedFrame(moved.client, frame({ player: { talk: { npc: "li_er", costs: fake.COSTS, leaves_at: null } } }));
    expect(moved.play.flows.state.request).toBeNull();
    expect(moved.play.flows.state.typing).toBeNull();

    const late = setup();
    const said = say(late.client, late.play);
    feedFrame(late.client, frame({ alone: true }));
    feedFrame(late.client, frame(), [meant(said, "act", { act: "ask", id: "t_rail" })]);
    await settle();
    expect(late.play.flows.state.request).toBeNull();
    expect(late.play.flows.state.typing).toBeNull();
  });
});

test.describe("the lines of a talk", () => {
  test("have the player's own words, and the person's line knows which action it answers", async () => {
    const { client, play, sent } = await confirmed("ask", "t_rail", "问问栏杆");
    feedFrame(client, frame({ says: SAID, player: { thinking: PARTNER } }), [ack(sent, "applied")]);
    expect(lines(play)).toEqual([
      { who: "you", how: "ask", subject: RAILING, words: "问问栏杆" },
      { who: "them", text: SAID, action: sent, verb: "ask", waits: true, came: { minutes: 10 } },
    ]);
  });

  /** The line of a confirmed act that the person is still thinking about, with the words they say at once. */
  const waiting = async (act = "ask", id = "t_rail") => {
    const { client, play, sent } = await confirmed(act, id);
    feedFrame(client, frame({ says: SAID, player: { thinking: PARTNER } }), [ack(sent, "applied")]);
    return { client, play, sent };
  };

  test("take the words of a reply that names their action, with the line of the notebook it wrote", async () => {
    const { client, play, sent } = await waiting();
    feedFrame(client, frame({ says: LATER }), [answered(sent, { entries: ["n_broke"] })]);
    expect(theirs(play)).toEqual([{ who: "them", text: LATER, action: sent, verb: "ask", waits: false, entry: "n_broke", came: { minutes: 10 } }]);
  });

  test("keep their words and get one sentence more where the reply has a tail", async () => {
    const { client, play, sent } = await waiting("entrust", "ask_bamboo");
    const tail = { zh: "不过得等天晴。", en: "But not before the weather clears." };
    feedFrame(client, frame({ says: LATER }), [answered(sent, { verb: "entrust", tail })]);
    const came = { minutes: 20, result: { verb: "entrust", ok: true, reason: null, wording: null, follow: null, actionId: sent } };
    expect(theirs(play)).toEqual([{ who: "them", text: SAID, action: sent, verb: "entrust", waits: false, tail, came }]);
  });

  test("stay as they are where the words on show are kept, and wait no more", async () => {
    const { client, play, sent } = await waiting();
    feedFrame(client, frame({ says: LATER, player: { thinking: PARTNER } }), [answered(sent, { result: "kept" })]);
    expect(theirs(play)).toEqual([{ who: "them", text: SAID, action: sent, verb: "ask", waits: false, came: { minutes: 10 } }]);
  });

  test("are left alone by a reply to another action", async () => {
    const { client, play } = await waiting();
    feedFrame(client, frame({ says: LATER, player: { thinking: PARTNER } }), [answered("another"), answered(null, { verb: "tell" })]);
    expect(theirs(play)).toMatchObject([{ text: SAID, waits: true }]);
  });

  /** An act made with a button, which names no action in the reply to it. */
  const pressed = (client: Client, play: Play, topic: string): void => {
    play.ask(topic, RAILING);
    feedFrame(client, frame({ says: SAID, player: { thinking: PARTNER } }), [ack(client.last.action_id, "applied")]);
  };

  test("of a button act take a reply that names none, when only one of this kind waits", () => {
    const { client, play } = setup();
    pressed(client, play, "t_rail");
    feedFrame(client, frame({ says: LATER }), [answered(null)]);
    expect(theirs(play)).toMatchObject([{ text: LATER, waits: false }]);
  });

  test("of two button acts of one kind that wait take no reply that names none, and wait no longer when nobody is thinking", () => {
    const { client, play } = setup();
    pressed(client, play, "t_rail");
    pressed(client, play, "li_er");
    feedFrame(client, frame({ says: LATER, player: { thinking: PARTNER } }), [answered(null)]);
    expect(theirs(play)).toMatchObject([{ text: SAID, waits: true }, { text: SAID, waits: true }]);
    feedFrame(client, frame({ player: { thinking: null } }));
    expect(theirs(play)).toMatchObject([{ text: SAID, waits: false }, { text: SAID, waits: false }]);
  });
});

test.describe("the result card of a typed request", () => {
  test("says what the words did to the answer, and takes the reply of the model when it comes", async () => {
    const { client, play, sent } = await confirmed();
    feedFrame(client, frame({ says: SAID, player: { thinking: PARTNER } }), [{ kind: "entrusted", tick: 1, npc: PARTNER, result: "agreed", wording: 3 }, ack(sent, "applied")]);
    expect(play.flows.state.request).toMatchObject({ phase: "result", ok: true, wording: 3, reply: SAID });
    feedFrame(client, frame({ says: LATER }), [answered(sent, { verb: "entrust" })]);
    expect(play.flows.state.request).toMatchObject({ phase: "result", reply: LATER });
  });
});

test.describe("the strip says who is thinking", () => {
  test("by the frame where the frame says, and by the notice of the host where it does not", () => {
    const { client, play } = setup();
    client.feed({ type: "notice", code: "thinking", message: "" });
    expect(play.isThinking(PARTNER)).toBe(true);
    feedFrame(client, frame({ player: { thinking: null } }));
    expect(play.isThinking(PARTNER)).toBe(false);
    client.feed({ type: "notice", code: "thinking", message: "" });
    expect(play.isThinking(PARTNER)).toBe(false);
    feedFrame(client, frame({ player: { thinking: PARTNER } }));
    expect(play.isThinking(PARTNER)).toBe(true);
    expect(play.isThinking("li_er")).toBe(false);
    // Listening is not thinking.
    feedFrame(client, frame({ player: { thinking: null, listening: PARTNER } }));
    expect(play.isThinking(PARTNER)).toBe(false);
  });

  test("at once after the player's own words, and a few seconds after a button", async () => {
    const now = performance.now;
    let later = 0;
    performance.now = () => now.call(performance) + later;
    try {
      const button = setup();
      button.play.ask("t_rail", RAILING);
      feedFrame(button.client, frame({ player: { thinking: PARTNER } }));
      expect(button.play.isThinking(PARTNER)).toBe(false);
      later = THINKING_DELAY_MS + 1;
      expect(button.play.isThinking(PARTNER)).toBe(true);
      later = 0;

      const typed = await confirmed("ask", "t_rail", "问问栏杆");
      feedFrame(typed.client, frame({ player: { thinking: PARTNER } }));
      expect(typed.play.isThinking(PARTNER)).toBe(true);
    } finally {
      performance.now = now;
    }
  });
});

test.describe("whether a sentence may be typed", () => {
  const can = (hud: Record<string, unknown>): boolean => {
    const { client, play } = setup();
    feedFrame(client, frame({ hud }));
    return play.canType;
  };

  test("is in a talk with a model to ask, while the budget or a local model lets the request out", () => {
    expect(can({})).toBe(true);
    expect(can({ stage: 1 })).toBe(true);
    expect(can({ stage: 2 })).toBe(false);
    expect(can({ cloud: false })).toBe(false);
    expect(can({ stage: 2, cloud: false, local: true })).toBe(true);
    // A frame with no budget.
    expect(can({ stage: null })).toBe(false);
  });

  test("is not without a model, outside a talk, or on the page of a recording", () => {
    expect(setup(false).play.canType).toBe(false);
    const { client, play } = setup();
    feedFrame(client, frame({ alone: true }));
    expect(play.canType).toBe(false);

    resetTicks();
    const recording = new Client();
    recording.hasModel = true;
    recording.state.scene = SCENE;
    const reading = new Play(recording.host, true);
    feedFrame(recording, frame(), [TALK_STARTS]);
    expect(reading.canType).toBe(false);
  });
});

test.describe("whether the page has a model to ask", () => {
  const client = (): HostClient => {
    const worker = { addEventListener: () => undefined, postMessage: (_message: PageToHost) => undefined, terminate: () => undefined };
    return new HostClient(worker as unknown as Worker, { allowServer: false });
  };

  test("is what the server host says of its own", () => {
    const host = client();
    expect(host.hasModel).toBe(false);
    host.state.ready = { model: false } as ReadyInfo;
    expect(host.hasModel).toBe(false);
    host.state.ready = { model: true } as ReadyInfo;
    expect(host.hasModel).toBe(true);
    // A provider of the page's own is not used by the server host.
    host.configure({ provider: "ollama" });
    host.state.ready = { model: false } as ReadyInfo;
    expect(host.hasModel).toBe(false);
  });

  test("is a provider that the page has configured and that needs no key, or whose key it holds", () => {
    const local = client();
    local.configure({ provider: "ollama" });
    expect(local.hasModel).toBe(true);

    const cloud = client();
    cloud.configure({ provider: "deepseek" });
    expect(cloud.hasModel).toBe(false);
    cloud.configure({ provider: "deepseek", key: "sk-test" });
    expect(cloud.hasModel).toBe(true);
    cloud.configure({ provider: "deepseek", key: "" });
    expect(cloud.hasModel).toBe(false);
    cloud.configure({ provider: null });
    expect(cloud.hasModel).toBe(false);
  });
});

test.describe("reading what a sentence meant", () => {
  test("takes the event of the core and no other", () => {
    expect(readMeant(meant("a1", "act", { act: "ask", id: "t_rail" }))).toEqual({ say: "a1", result: "act", act: "ask", id: "t_rail" });
    expect(readMeant(meant("a1", "unheard", { cause: "timeout" }))).toEqual({ say: "a1", result: "unheard" });
    expect(readMeant(meant("a1", "act", { act: "sing" }))).toEqual({ say: "a1", result: "unclear" });
    expect(readMeant(ack("a1", "applied"))).toBeNull();
    expect(readMeant({ kind: "meant", tick: 1, result: "unclear" })).toBeNull();
  });

  test("finds no offer for a thing without an id or a frame without a player", () => {
    expect(meantOffer("ask", null, null, [])).toBeNull();
    expect(meantOffer("entrust", "ask_bamboo", null, [])).toBeNull();
  });

  test("sends words without the blanks at their ends, with any half of a split character replaced", () => {
    expect(sentWords("  问问栏杆 \n")).toBe("问问栏杆");
    expect(sentWords("a\uD800b")).toBe("a\uFFFDb");
  });

  test("reads how the words were weighed from the answer of the request", () => {
    expect(wordingOf([{ kind: "entrusted", tick: 1, npc: PARTNER, wording: -2 }], PARTNER)).toBe(-2);
    expect(wordingOf([{ kind: "entrusted", tick: 1, npc: "li_er", wording: 2 }], PARTNER)).toBeNull();
    expect(wordingOf([{ kind: "entrusted", tick: 1, npc: PARTNER }], PARTNER)).toBeNull();
  });
});
