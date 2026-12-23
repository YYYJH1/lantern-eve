/**
 * What the page says of the manager's dealings with people: the words for the reasons the core gives
 * when it refuses an action, and for the events that come of telling, entrusting, promising and
 * speaking in public (see core/lantern_core/world/bridge/speak.py, lies.py, entrust.py, pledges.py and
 * assembly.py). A reason or an event the page has no words for is left to the caller's fallback.
 */
import type { CoreEvent } from "../shared/protocol.ts";
import { hasMessage, type MessageKey, translate } from "../i18n/index.ts";
import type { Name } from "./scene.ts";
import { zhNumeral } from "./ui/format.ts";
import { countName } from "./ui/paper-text.ts";

/** The words of a note: the text of the page under `key`, and the values that go into it. */
export interface Dealing {
  /** `bad` is news that goes against the player: a lie found out, a promise that lapsed. */
  kind: "info" | "bad";
  key: MessageKey;
  values: Record<string, string | number | Name>;
  /** The note is itself the answer to the request, and stands where the plain yes would. */
  answer?: true;
  /** A sentence of the note that names people who can be gone to, and who they are: their names in it are buttons. */
  named?: { people: string[]; sentence: Name };
}

export interface DealingContext {
  /** The name of a person, a place or a thing, in both languages. */
  nameOf(id: string): Name;
  /** The id the core gives the manager in its records of who said what. */
  playerId: string;
}

/**
 * The key of the text for a refusal: one for this action and this reason, else one for the reason
 * alone, else the general text. `speak_publicly` is `speak` under another name.
 */
export function refusalKey(type: string, reason: string): MessageKey {
  const action = type === "speak_publicly" ? "speak" : type;
  const key = [`ack.${action}.${reason}`, `ack.${reason}`].find((k): k is MessageKey => hasMessage(k));
  return key ?? "ack.other";
}

/** A value of a text that is built for both languages at once: a number or a string as it is, or a name, which has one form in each. */
type Slot = string | number | Name;
const inLanguage = (values: Record<string, Slot> | undefined, lang: "zh" | "en"): Record<string, string | number> | undefined =>
  values === undefined ? undefined : Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === "object" ? value[lang] : value]));
const both = (key: MessageKey, values?: Record<string, Slot>): Name => ({ zh: translate("zh", key, inLanguage(values, "zh")), en: translate("en", key, inLanguage(values, "en")) });

/** What a promise is, in both languages: "a front-row stall", "10 coins in wages", "三十文工钱". An unknown kind is said as the core gave it. */
export function pledgeName(what: string, item: string, amount: number): Name {
  if (what === "stall" && hasMessage(`pledge.stall.${item}`)) return both(`pledge.stall.${item}` as MessageKey);
  if (what === "role" && hasMessage(`pledge.role.${item}`)) return both(`pledge.role.${item}` as MessageKey);
  if (what === "wage") return both("pledge.wage", { amount: countName(amount) });
  if (what === "slot") return both("pledge.slot", { n: slotName(item) });
  const raw = item === "" ? what : `${what} ${item}`;
  return { zh: raw, en: raw };
}

/** The place in the programme that a promise is for (the core names it by a digit), as a number in the language: 3, 三. */
const slotName = (item: string): Name => (/^\d+$/.test(item) ? dayNumber(Number(item)) : { zh: item, en: item });

/** A game day, as a number in the language: 3, 三. */
export const dayNumber = (day: number): Name => ({ zh: zhNumeral(day), en: String(day) });

/** What came of a telling, by the `outcome` of the event. */
const TOLD = new Map<string, MessageKey>([
  ["took", "note.told.took"],
  ["knew", "note.told.knew"],
  ["doubted", "note.told.doubted"],
  // Said to the person it is about: an answer to it, a thing that speaks for them, or the truth.
  ["faced", "note.told.faced"],
  ["cleared", "note.told.cleared"],
  ["owned", "note.told.owned"],
]);

const lowered = (name: Name): Name => ({ zh: name.zh, en: name.en.toLowerCase() });

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0);

/** How many people somebody still wants to see at the bridge: 两, which stands before 个熟人, and "two more familiar faces". */
const FACES = ["one", "two", "three", "four", "five", "six"];
const facesName = (n: number): Name => ({ zh: countName(n).zh, en: n === 1 ? "one more familiar face" : `${FACES[n - 1] ?? n} more familiar faces` });

const listed = (names: readonly Name[]): Name => ({ zh: names.map((name) => name.zh).join("、"), en: names.map((name) => name.en).join(" or ") });

/**
 * A yes to helping at the bridge from somebody who is not a helper yet (`joined` false): they wait for people they know to go first, for the
 * manager to call for helpers, or for both. `friends` are those of theirs the manager could ask. Null where the event has them waiting for nothing.
 */
function waitingNote(event: CoreEvent, who: (id: unknown) => Name): Dealing | null {
  const waits = Math.max(0, count(event.waits));
  if (event.called === true && waits === 0) return null;
  const friends = (Array.isArray(event.friends) ? event.friends : []).filter((id): id is string => typeof id === "string" && id !== "");
  const asked = both("note.entrust.askFirst", { names: listed(friends.map(who)) });
  const ask = friends.length === 0 ? null : { zh: asked.zh, en: ` ${asked.en}` };
  return {
    kind: "info",
    key: event.called === true ? "note.entrust.waits" : waits > 0 ? "note.entrust.waitsCallFriends" : "note.entrust.waitsCall",
    // the one who would help is the one who was asked, or the one that somebody else went to persuade
    values: { name: who(event.request === "persuade" ? event.detail : event.npc), n: facesName(waits), ask: ask ?? "" },
    ...(ask === null ? {} : { named: { people: friends, sentence: ask } }),
    ...(event.request === "join" ? { answer: true as const } : {}),
  };
}

/** The note for an event of the manager's dealings, or null for an event that has none. */
export function dealingNote(event: CoreEvent, ctx: DealingContext): Dealing | null {
  const who = (id: unknown): Name => ctx.nameOf(text(id));
  switch (event.kind) {
    case "told": {
      // The town's own tellings, between neighbours, are not the manager's.
      if (event.speaker !== ctx.playerId) return null;
      const key = TOLD.get(text(event.outcome));
      // A lie that was caught has the note of the event that says so.
      return key === undefined ? null : { kind: "info", key, values: { name: who(event.listener) } };
    }
    case "lie_caught":
      return { kind: "bad", key: "note.lieCaught", values: { name: who(event.npc) } };
    case "entrusted":
      // A refusal is noted from the acknowledgement. A testimony and the call of the clan have notes of their own.
      if (event.result !== "agreed" || event.request === "testify" || event.request === "convene") return null;
      if (event.joined === false && event.pending !== true) {
        const waiting = waitingNote(event, who);
        if (waiting !== null) return waiting;
      }
      return { kind: "info", key: event.pending === true ? "note.entrust.pending" : "note.entrust.agreed", values: { name: who(event.npc) } };
    case "entrust_done":
      return event.result === "done" ? { kind: "info", key: "note.entrust.done", values: { name: who(event.npc) } } : { kind: "bad", key: "note.entrust.failed", values: { name: who(event.npc) } };
    case "entrust_withdrawn":
      return { kind: "bad", key: "note.entrust.withdrawn", values: { name: who(event.npc) } };
    case "testified": {
      const written = Array.isArray(event.entries) ? event.entries.length : 0;
      const key = written === 0 ? "note.testified.none" : written === 1 ? "note.testified.one" : "note.testified.some";
      return { kind: "info", key, values: { name: who(event.npc), n: countName(written) } };
    }
    case "convened":
      return { kind: "info", key: "note.convened", values: {} };
    case "pledged":
      return {
        kind: "info",
        key: "note.pledged",
        values: { name: who(event.npc), what: pledgeName(text(event.what), text(event.item), count(event.amount)), due: dayNumber(count(event.due)) },
      };
    case "pledge_kept":
      return { kind: "info", key: "note.pledgeKept", values: { name: who(event.npc) } };
    case "pledge_broken":
      return { kind: "bad", key: "note.pledgeBroken", values: { name: who(event.npc) } };
    case "spoke":
      return {
        kind: "info",
        key: event.cleared === true ? "note.spoke.cleared" : "note.spoke",
        values: { where: lowered(who(event.venue)), named: countName(count(event.named)), accepted: countName(count(event.accepted)) },
      };
    // The scene where the clan book was put right: a manager who was there hears it said over the map, and one who was not has its title.
    case "book_mended":
      return event.seen !== true && typeof event.venue === "string" ? { kind: "info", key: "quarrel.scene.title", values: {} } : null;
    case "feast":
      return { kind: "info", key: "note.feast", values: { where: lowered(who(event.venue)) } };
    default:
      return null;
  }
}
