/**
 * A sentence the player types in a talk. The core says which act of the game the sentence means (the event `meant`), the page shows
 * a card ("You mean: ...") and sends the ordinary action, with the words, only when the player says yes. The page decides nothing of
 * what was meant: what is here is what the box holds meanwhile, how the event is read, and how the thing it names is found in the frame.
 */
import type { CoreEvent } from "../shared/protocol.ts";
import type { FramePlayer, Offer } from "./frame.ts";
import type { NotebookEntry } from "./notebook.ts";

/** What the box says about the last sentence: the core did not understand it, or no answer came. */
export type TypingOutcome = "unclear" | "unheard";

/** The box of a talk. */
export interface Typing {
  /** The person the sentence is for. */
  npc: string;
  /** What is in the box. */
  draft: string;
  /** The id of the `say` that has no answer yet. */
  waiting: string | null;
  outcome: TypingOutcome | null;
}

/** The acts of the game that a sentence can mean. */
export type MeantAct = "ask" | "ask_source" | "tell" | "entrust" | "promise" | "gift" | "leave";

/** The acts whose thing the page has to find in the frame before it can show a card for them. */
export type OfferedAct = Exclude<MeantAct, "gift" | "leave">;

const MEANT_ACTS: readonly MeantAct[] = ["ask", "ask_source", "tell", "entrust", "promise", "gift", "leave"];

/** The event `meant`: what the core made of the sentence that the `say` with this id carried. */
export type Meant = { say: string } & ({ result: "act"; act: MeantAct; id: string | null } | { result: TypingOutcome });

/** Reads the event `meant`, or null for another event. An act the page does not know counts as not understood. */
export function readMeant(event: CoreEvent): Meant | null {
  if (event.kind !== "meant" || typeof event.say !== "string") return null;
  if (event.result === "unclear") return { say: event.say, result: "unclear" };
  if (event.result !== "act") return { say: event.say, result: "unheard" };
  const act = MEANT_ACTS.find((known) => known === event.act);
  if (act === undefined) return { say: event.say, result: "unclear" };
  return { say: event.say, result: "act", act, id: typeof event.id === "string" ? event.id : null };
}

/**
 * The offer a card is made of, for a thing the core named by its id: among what the person can be asked about, the lines of the
 * notebook, or the offers of the verb, all in the frame that has the event. Null where the frame does not have it.
 */
export function meantOffer(act: OfferedAct, id: string | null, player: FramePlayer | null, entries: readonly NotebookEntry[]): Offer | null {
  if (id === null || player === null) return null;
  if (act === "ask") {
    const topic = player.topics.find((t) => t.id === id);
    return topic === undefined ? null : { id, name: topic.name, body: { topic: id } };
  }
  if (act === "ask_source") {
    const entry = entries.find((e) => e.id === id);
    return entry === undefined ? null : { id, name: entry.text, body: { entry: id } };
  }
  return player.offers[act]?.find((offer) => offer.id === id) ?? null;
}

/** The words the box sends: without the blanks at the ends, and with any half of a split character replaced. */
export const sentWords = (draft: string): string => draft.trim().toWellFormed();

/**
 * What the player's words did to the answer of a request, as the event `entrusted` of the person says it (`wording`, from -10 to 10).
 * Null where nothing was weighed.
 */
export function wordingOf(events: readonly CoreEvent[], npc: string): number | null {
  const weighed = events.find((event) => event.kind === "entrusted" && event.npc === npc);
  return typeof weighed?.wording === "number" ? weighed.wording : null;
}
