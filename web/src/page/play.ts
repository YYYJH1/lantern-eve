/**
 * The player's side of the game: what the page does with the actions of the festival manager and
 * with what the core answers. It sends the actions of core/lantern_core/world/bridge/player.py
 * (`move`, `talk`, `leave`, `ask`, `ask_source`, `listen`, `look`), the call for helpers (`rally`),
 * and the actions that the town offers for a choice (`tell`, `entrust`, `promise`, `speak`). It listens
 * to the events that come back with each frame: the acknowledgement of each action (a refusal is
 * shown with its reason), the walk, the talk and what was said in it, what was written into the
 * notebook, what came of the manager's dealings with people (`deals.ts`), and the ending.
 *
 * The core decides everything. The page keeps only what it needs to draw and to explain: where the
 * player was told to go, whom they are walking up to, the lines of the talk in progress, the notes
 * over the map, a reply that is slow to come, and the ending.
 *
 * The ending comes whole (with its reveal) in the `ending` event and in the frame of that call, and
 * from the host in an `ending` message when a game is created, loaded or sent in a state. The frames
 * after the call that made it carry the ending without its reveal. The page shows the first whole
 * ending it gets and keeps it, and when a frame is all it has it shows the label and the numbers and
 * asks the host for the whole.
 */
import type { CoreEvent, HostToPage, PageNotes, SaveMeta } from "../shared/protocol.ts";
import { aloudShow } from "./aloud.ts";
import { type AutoMark, Autosave } from "./autosave.ts";
import { type CaseNotes, readCaseNotes } from "./case-notes.ts";
import type { HostClient } from "./client.ts";
import { type Dealing, refusalKey } from "./deals.ts";
import { Director, type DirectorEnv, readMoments } from "./director.ts";
import { Eggs, isAct } from "./eggs.ts";
import { endingFromHud, type EndingView, readEnding } from "./ending.ts";
import { Album, cardsOf, type MomentCard } from "./moments.ts";
import { Flows } from "./flows.ts";
import { type LeavesAt, type Offer, readFrame, readLeavesAt, type ViewFrame } from "./frame.ts";
import { Guide } from "./guide.ts";
import { WorldHold } from "./hold.ts";
import { readVerbs } from "./hud.ts";
import { getLang, type MessageKey } from "../i18n/index.ts";
import { hearClerk, readClerk, type ClerkStory } from "./clerk.ts";
import { readNotebook } from "./notebook.ts";
import { type HeartWhy, whyOf } from "./relations.ts";
import { entryOfAnswer } from "./talk-frame.ts";
import { failureOf, type SaveFailure, SaveNotices } from "./save-notice.ts";
import { type Name, parseScene, type Scene } from "./scene.ts";
import { Skip } from "./skip.ts";
import { EMPTY_SLICE, readSlice, type SliceFrame } from "./slice.ts";
import { countName } from "./ui/paper-text.ts";

/** How close to a person the player must stand to talk to them: the core's `TALK_RANGE`, in cells. */
export const TALK_RANGE = 2;
/** How long a note stays over the map, in milliseconds. */
export const NOTE_MS = 5200;
const MAX_NOTES = 4;
/** How long the line that says a reply is slow to come stays, if nothing ends it first, in milliseconds. */
export const THINKING_MS = 20_000;
/** How long a ring stays on the map round the person or the place it draws the eye to, in milliseconds. */
export const PING_MS = 4200;
/** An approach gives up after this many orders to walk. */
const MAX_APPROACH_ORDERS = 7;
/** The ticks between two orders of one approach. */
const APPROACH_GAP = 10;

export type NoteValues = Record<string, string | number | Name>;

export interface PlayNote {
  id: number;
  /** `refused` is the town saying no, `bad` news that goes against the player, `info` everything else. */
  kind: "refused" | "info" | "bad";
  key: MessageKey;
  values: NoteValues;
  /** For a refusal, the reason the core gave. */
  reason: string | null;
}

/** What the player does in a talk, as the lines of the talk name it. */
export type TalkAct = "ask" | "source" | "tell" | "entrust" | "promise" | "gift";

/** The answer to a request or a promise. */
export interface CameResult {
  verb: "entrust" | "promise";
  ok: boolean;
  reason: string | null;
  /** What the player's words did to the answer (the event `entrusted`), null where nothing was weighed. */
  wording: number | null;
  /** The request to go on with, once the promise the person asked for in return is made, until it is asked again. */
  follow: Offer | null;
  actionId: string;
}

/** Something the core did for an act, in the words of the page. */
export interface CameFact {
  key: MessageKey;
  values: NoteValues;
  /** News that goes against the player. */
  bad?: boolean;
  /** It is the answer itself, and stands where the plain yes would. */
  answer?: true;
  /** A sentence of it that names people who can be gone to: their names are buttons (`deals.ts`). */
  named?: Dealing["named"];
}

/** A change of the person's hearts, in half hearts, and why. */
export interface CameHeart {
  delta: number;
  why: HeartWhy;
}

/** What came of an act, which the talk writes in a small line under the words it belongs to. */
export interface Came {
  result?: CameResult;
  facts?: CameFact[];
  /** The minutes it took. */
  minutes?: number;
  hearts?: CameHeart[];
}

export type TalkLine =
  /** `words` are the player's own, which the line shows in place of the words of the page. */
  | { who: "you"; how: TalkAct; subject: Name; speech?: MessageKey; words?: string; came?: Came }
  | {
      who: "them";
      text: Name;
      /** The people the line sends the player to. */
      points?: string[];
      /** The line of the notebook this answer wrote, when it did: the answer can be followed by asking who told them. */
      entry?: string;
      /** The id of the action the line answers, and the type of it. */
      action: string;
      verb: string;
      /** Whether a reply of a model in the person's own words may still come for this line. */
      waits: boolean;
      /** One more sentence said after the words of the line, as a reply to a request or a promise may add. */
      tail?: Name;
      came?: Came;
      /** What they said as they had to go, the last line of the sheet. */
      parting?: boolean;
    };

/** A talk as the page keeps it: whom it is with and what has been said. */
export interface TalkRecord {
  npc: string;
  lines: TalkLine[];
  /** The time of day at which the person has to go, when the core said. */
  leavesAt: LeavesAt | null;
  /** What the person said as the talk opened (the greeting the core chose), when they said something: the log of the talk begins with it. */
  opening?: Name;
  /** What came of the greeting itself: the trust of the first talk of the day. */
  openingCame?: Came;
}

type TheirLine = Extract<TalkLine, { who: "them" }>;

/** The words an event carries in both languages, `{zh, en}` (`text` of `replied`, `tail` of `answered`), or null where it has none. */
function readWords(value: unknown): Name | null {
  if (typeof value !== "object" || value === null) return null;
  const { zh, en } = value as Record<string, unknown>;
  return typeof zh === "string" && typeof en === "string" ? { zh, en } : null;
}

/** The player's actions that are a line of a talk, and the act each is. */
const TALK_ACTS: Readonly<Record<string, TalkAct>> = { ask: "ask", ask_source: "source", tell: "tell", entrust: "entrust", promise: "promise", gift: "gift" };

/** The acts a model may be asked to answer: after one of them the strip may say that the person is thinking. */
const ANSWERED_ACTS: ReadonlySet<string> = new Set(["ask", "ask_source", "tell", "entrust", "promise"]);

/** How long after an act made with a button the strip says that the person is thinking, in milliseconds. */
export const THINKING_DELAY_MS = 3000;


export interface Destination {
  x: number;
  y: number;
  place: string | null;
  /** True once the core has said yes. */
  walking: boolean;
}

export type BoatInspection =
  | { mode: "inspect"; scratched: boolean }
  | { mode: "recorded"; entry: string | null }
  | { mode: "review"; entry: string };

/**
 * An act that waits for the player to say yes: the call for helpers, which is made once in the five days, laying out all that is held, and the meal of
 * the two families.
 */
export type Confirm = { act: "rally" } | { act: "show" | "meal"; body: Record<string, unknown>; name: Name };

export interface PlayState {
  notes: PlayNote[];
  /** The act that waits for a yes, or null. */
  confirm: Confirm | null;
  boatInspection: BoatInspection | null;
  /** The sheet of tonight's arrangements is up. */
  tonightOpen: boolean;
  caseNotes: CaseNotes;
  clerk: ClerkStory | null;
  destination: Destination | null;
  /** The person the player is walking up to, to talk to them. */
  approach: { npc: string; orders: number; lastTick: number } | null;
  talk: TalkRecord | null;
  /** The talk with a person who has had to go: what was said stays on the sheet, and the page holds the world until it is put away (`putAway`). */
  gone: TalkRecord | null;
  /**
   * A reply the player waits for that is slow to come (the server host says so with a `thinking`
   * notice): whose it is, and the line of theirs on show when the notice came, so that a new line
   * ends it. The core's `replied` event ends it too, whether or not the line is a new one.
   */
  thinking: { npc: string; shown: string } | null;
  /** Ids of the notebook entries that were added and that the player has not seen yet. */
  fresh: string[];
  ending: EndingView | null;
  /** Whether the ending page is showing. It can be put away to look at the town. */
  endingOpen: boolean;
  /** The autosave that was made a moment ago, which the page says so for. */
  saved: AutoMark | null;
  /** The kind of the save that could not be made, which the page says so for until the player puts the notice away or a save is made. */
  saveFailed: SaveFailure | null;
  /** Somebody the page draws the eye to on the map for a few seconds: a person a reply pointed to, a person a step of the guide is about. */
  ping: Ping | null;
  /** The person whose hearts are open on a card, or null. */
  heartsOpen: string | null;
  /** How many times the player has turned to the map, by pressing it or by going to somebody from the book of the people. Each time folds the slip that hangs over it. */
  mapTurns: number;
}

/** A ring on the map round a person or a place, until `until` on the clock of the page. */
export interface Ping {
  id: string;
  kind: "person" | "place";
  until: number;
}

export interface Sent {
  type: string;
  /** What the action was about, for the lines of a talk. */
  subject?: Name;
  /** The player's words when a specific action has a spoken line. */
  speech?: MessageKey;
  npc?: string;
  /** A walk that is part of an approach. */
  approach?: boolean;
  /** Orders already spent reaching the person when this greeting was sent. */
  walks?: number;
  /** The flow of the slice (a request with its preview, a judgement, a hint, a speech in public, a typed sentence) that waits for the answer, which `Flows` takes. */
  flow?: "request" | "judge" | "hint" | "clarify" | "statement" | "say";
  /** The words the player typed, which are the line of the talk for them. */
  words?: string;
  /** The minutes the act takes, as the talk priced it when it was sent. */
  minutes?: number;
  /** An action of the page and not of the player's, which says nothing when the core turns it down (the show controller's). */
  silent?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const fresh = (): PlayState => ({ notes: [], confirm: null, boatInspection: null, tonightOpen: false, caseNotes: {}, clerk: null, destination: null, approach: null, talk: null, gone: null, thinking: null, fresh: [], ending: null, endingOpen: false, saved: null, saveFailed: null, ping: null, heartsOpen: null, mapTurns: 0 });

/** How long the line that says the game was saved by itself stays over the map, in milliseconds. */
export const SAVED_MS = 3500;

/** What the frame being read has of the talk, to be written under its lines once the frame has been read. */
interface Turn {
  /** The act of the talk that the core took in this frame, and whom it was made with. */
  actor: { npc: string; type: string; flow: Sent["flow"] } | null;
  /** What the person has said last in answer to an act of this frame, and who. Over their head may be their parting words by now. */
  said: { npc: string; text: Name } | null;
  /** The line that the act wrote. */
  line: TalkLine | null;
  facts: CameFact[];
  hearts: Array<CameHeart & { npc: string }>;
}

const noTurn = (): Turn => ({ actor: null, said: null, line: null, facts: [], hearts: [] });

const sameName = (a: Name, b: Name): boolean => a.zh === b.zh && a.en === b.en;

/** Chebyshev distance, as the king walks, which is how the core measures reach. */
export const cellDistance = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export class Play {
  state: PlayState = fresh();
  /** The latest frame, read. */
  view: ViewFrame | null = null;
  /** The events of the frame being read, for what has to look at the whole of a frame. */
  frameEvents: readonly CoreEvent[] = [];
  /** The flows of the page: tasks, requests with a preview, the notebook's pairing, the recap. */
  readonly flows: Flows = new Flows(this);
  /** Why the world is held by the page: the notebook, a card of the guide. */
  readonly hold: WorldHold;
  /** The help: the tutorial of the first day, the signals of the world, the clan elder. */
  readonly guide: Guide = new Guide(this);
  /** The button that skips to the next thing: when it is offered, and the run at a high pace that it begins. */
  readonly skip: Skip = new Skip(this);
  /** The shows on the map: the moments of the festival, and the festival night before the ending page (`director.ts`). */
  readonly director: Director;
  /** The saves the page makes by itself, each morning and at the ending (`autosave.ts`). */
  readonly autosave: Autosave;
  /** What the page has said of saves that failed, which outlives a new game: the trouble is the browser's. */
  private readonly saveNotices = new SaveNotices();
  /** The pictures of the moments of this game, which the ending page shows and a save keeps if it has room (`moments.ts`). */
  readonly album: Album = new Album();
  /** The small secrets of the town: the riddle lantern, the watchman's verse, a rumour about the manager (`eggs.ts`). */
  readonly eggs: Eggs = new Eggs(this);

  private readonly sent = new Map<string, Sent>();
  private turn: Turn = noTurn();
  private lastAction = "";
  /** The last act sent that a model may answer: whether it carried words, and when it went out, on the page's clock. */
  private lastAsked: { words: boolean; at: number } | null = null;
  private noteId = 1;
  private knownEntries: Set<string> | null = null;
  /** Ids of the people who joined the call in the frame being read. */
  private joined: string[] = [];
  private sceneRaw: object | null = null;
  private parsed: Scene | null = null;
  private tick = 0;
  /** Counts the games the page has seen, so that the answer to a question about an earlier game is not taken for this one's. */
  private epoch = 0;
  /** Whether the host has been asked for the whole ending of this game. */
  private asked = false;
  /** Whether the cloud could be reached as of the last frame that said, to note a change. */
  private cloud: boolean | null = null;

  /**
   * `readOnly` is for the page that plays a recording: nothing it does is sent, and no game is played
   * (`playing` is false), so that a click on the map or on a person is a look and no more.
   */
  constructor(
    private readonly client: HostClient,
    private readonly readOnly = false,
    clock?: DirectorEnv,
  ) {
    this.director = new Director(this, clock);
    this.hold = new WorldHold(client);
    this.autosave = new Autosave(client);
    this.autosave.onSaved = (mark) => this.noteSaved(mark);
    this.autosave.onFailed = (err) => this.noteSaveFailed(err);
    client.tap((message) => this.onMessage(message));
    // A save keeps what the page has that the core does not: the paper or the recap of the morning and the summary of the night, until the player puts them away.
    if (!readOnly) client.pageNotes = () => this.keepNotes();
  }

  /** What a save keeps with the game: what the flows keep (the paper of the morning, the summary of the night), the pictures of the moments and the riddles that were guessed. Null where there is none. */
  private keepNotes(): PageNotes | null {
    const notes: PageNotes = { ...(this.flows.keep() ?? {}), ...(this.album.keep() ?? {}), ...(this.eggs.keep() ?? {}) };
    if (this.state.clerk) notes.clerk = { ...this.state.clerk };
    if (Object.keys(this.state.caseNotes).length) notes.caseNotes = { ...this.state.caseNotes };
    return Object.keys(notes).length === 0 ? null : notes;
  }

  /** The moments of the game as the foot of the ending page shows them, in the order they happened. Empty where the game has none. */
  get momentCards(): MomentCard[] {
    return cardsOf(readMoments(this.view?.raw.moments), this.album);
  }

  /** Whether this is the page of a recording, which acts for nobody. */
  get isReadOnly(): boolean {
    return this.readOnly;
  }

  /** The scene of the running game, read once for each time it changes. */
  get scene(): Scene | null {
    const raw = this.client.state.scene;
    if (raw !== this.sceneRaw) {
      this.sceneRaw = raw;
      this.parsed = raw === null ? null : parseScene(raw);
    }
    return this.parsed;
  }

  /** The tick of the latest frame. */
  get now(): number {
    return this.tick;
  }

  /** The host client behind this player's side. */
  get hostClient(): HostClient {
    return this.client;
  }

  private sliceRaw: object | null = null;
  private sliceRead: SliceFrame = EMPTY_SLICE;

  /** What the latest frame says of the slice (tasks, commitments, the recap), read once for each frame. */
  get slice(): SliceFrame {
    const raw = this.view?.raw ?? null;
    if (raw !== this.sliceRaw) {
      this.sliceRaw = raw;
      this.sliceRead = raw === null ? EMPTY_SLICE : readSlice(raw);
      const last = this.sliceRead.statement?.last;
      const saved = last && this.flows.state.speeches.find(s => s.result.day === last.day);
      if (last && saved?.result.minute !== undefined) last.minute = saved.result.minute;
    }
    return this.sliceRead;
  }

  /** Tells the views that something on the player's side changed. */
  touch(): void {
    this.client.touch();
  }

  /** Set by the page: brings a person into view, which is to put the open book away, pick them on the map and show their card. */
  onFocus: ((id: string) => void) | null = null;

  /** Set by the page: puts the book away and turns the camera of the map to a person, who is picked with their card. */
  onVisit: ((id: string) => void) | null = null;

  /** Somebody in the book of the people is pressed: the map goes to them and rings them. */
  visit(id: string): void {
    if (this.onVisit === null) return;
    this.turnToMap();
    this.ping(id);
    this.onVisit(id);
  }

  /** Draws the eye to a person or a place on the map with a ring, for a few seconds. */
  ping(id: string, kind: Ping["kind"] = "person", ms = PING_MS): void {
    const ping: Ping = { id, kind, until: performance.now() + ms };
    this.state.ping = ping;
    this.client.touch();
    setTimeout(() => {
      if (this.state.ping !== ping) return;
      this.state.ping = null;
      this.client.touch();
    }, ms);
  }

  /** A reply has sent the player to somebody: they are brought into view, ringed on the map, and become a lead. */
  pointTo(npc: string, from: string): void {
    if (this.readOnly) return;
    this.flows.addLead(npc, from);
    this.ping(npc);
    this.onFocus?.(npc);
    this.client.touch();
  }

  /**
   * A press on the name of somebody to go to, such as a friend whom somebody waits for: the manager walks up to them and talks. A talk cannot be walked
   * out of, so in one they are brought into view and kept as a lead, as a name in a reply is.
   */
  seek(npc: string, from: string): void {
    if (this.readOnly) return;
    if (this.state.talk === null) this.talkOrWalk(npc);
    else this.pointTo(npc, from);
  }

  /** The button at the foot of the summary of the night: the card is put away and the run to the next thing begins. */
  restUntilMorning(): void {
    this.flows.dismissNight();
    if (!this.skip.running) this.skip.press(true);
  }

  /** Whether this game has a player to act for: the bridge town does, the demo world does not. */
  get playing(): boolean {
    return !this.readOnly && this.scene?.player != null && this.view?.player != null;
  }

  // --- Actions ----------------------------------------------------------------------------

  /**
   * Whether the world is running fast to pay for an act of the talk: a talk is open, the clock is not held, and it runs faster
   * than the common pace (the core's `[20, 1]`). The badge says that time is passing meanwhile.
   */
  get paying(): boolean {
    const s = this.client.state;
    return this.state.talk !== null && !s.paused && s.rate[0] > s.rate[1];
  }

  /**
   * Whether an act of the talk is still to be paid for: a talk is open and the clock runs faster than the common pace, held by the
   * player's pause or not. Another act would pile up on it, so the acts wait until the world stands still again. Leaving does not
   * wait.
   */
  get owing(): boolean {
    const s = this.client.state;
    return this.state.talk !== null && s.rate[0] > s.rate[1];
  }

  /**
   * Whether a sentence may be typed: a talk is on, the page plays, there is a model to ask, and the core would let the request out.
   * The request is for the cheap model, which the budget gate stops with the cloud (stage 2) unless a local model is there.
   */
  get canType(): boolean {
    if (this.state.talk === null || !this.playing || !this.client.hasModel) return false;
    const hud = this.view?.hud ?? {};
    return (typeof hud.stage === "number" && hud.stage < 2 && hud.cloud !== false) || hud.local === true;
  }

  /** Sends an action of the manager and remembers what it was about, to read the core's answer by. */
  send(body: Record<string, unknown>, extra: Omit<Sent, "type"> = {}): string {
    if (this.readOnly) return "";
    const type = String(body.type);
    if (extra.silent !== true && isAct(type)) this.eggs.acted();
    this.guide.noteUsed(body);
    // The player went on to another act of the talk: a sentence that was waiting to be heard is forgotten.
    if (TALK_ACTS[type] !== undefined || type === "leave") this.flows.forgetSentence();
    if (ANSWERED_ACTS.has(type)) this.noteAsking(typeof body.words === "string");
    const id = this.client.player(body);
    if (extra.silent !== true) this.lastAction = id;
    const minutes = this.minutesOf(type);
    this.sent.set(id, { type, ...(minutes === null ? {} : { minutes }), ...extra });
    if (this.sent.size > 40) {
      const oldest = this.sent.keys().next();
      if (oldest.done !== true) this.sent.delete(oldest.value);
    }
    return id;
  }

  /** The minutes a question or a telling takes in the talk on now, or null for an act that the talk does not price so. */
  private minutesOf(type: string): number | null {
    const costs = this.view?.player?.talk?.costs;
    if (costs == null) return null;
    return type === "ask" ? costs.ask : type === "ask_source" ? costs.askSource : type === "tell" ? costs.tell : null;
  }

  private noteAsking(words: boolean): void {
    const asked = { words, at: performance.now() };
    this.lastAsked = asked;
    if (words) return;
    // The line that says the person is thinking comes a little later for an act made with a button.
    setTimeout(() => {
      if (this.lastAsked === asked) this.client.touch();
    }, THINKING_DELAY_MS);
  }

  /**
   * Whether the strip says that this person is thinking. A core that says who is thinking decides: at once where the last act
   * carried the player's words, and a few seconds after it where it was made with a button, whose line of the rules the person has
   * said already. Where the frame does not say, the notice of the host does.
   */
  isThinking(npc: string): boolean {
    const awaited = this.view?.player?.thinking;
    if (awaited === undefined) return this.state.thinking?.npc === npc;
    if (awaited !== npc) return false;
    const asked = this.lastAsked;
    return asked === null || asked.words || performance.now() - asked.at >= THINKING_DELAY_MS;
  }

  /** The player has turned to the map: see `PlayState.mapTurns`. */
  turnToMap(): void {
    this.state.mapTurns++;
    this.client.touch();
  }

  /** A click on the ground: walk to the place if it was on one, else to the cell. */
  goTo(hit: { x: number; y: number; place: string | null }): void {
    if (!this.playing) return;
    this.state.approach = null;
    const place = hit.place === null ? undefined : this.scene?.places.find((p) => p.id === hit.place);
    if (place !== undefined) {
      const door = place.door;
      this.state.destination = door === null ? null : { x: door[0], y: door[1], place: place.id, walking: false };
      this.send({ type: "move", place: place.id });
    } else {
      this.state.destination = { x: hit.x, y: hit.y, place: null, walking: false };
      this.send({ type: "move", x: hit.x, y: hit.y });
    }
    this.client.touch();
  }

  /** Talks to a person now if they are within reach, and walks up to them first if they are not. */
  talkOrWalk(npc: string): void {
    const view = this.view;
    const me = view?.player;
    const them = view?.people.find((p) => p.id === npc);
    if (me == null || them === undefined || !this.playing) return;
    if (cellDistance(me, them) <= TALK_RANGE) this.talk(npc);
    else this.walkUpTo(npc);
  }

  /** Puts away the sheet of a talk whose person has gone, and lets the world go on. */
  putAway(): void {
    if (this.state.gone === null) return;
    this.state.gone = null;
    this.hold.set("talk-gone", false);
    this.client.touch();
  }

  talk(npc: string, walks = 0): void {
    if (!this.playing) return;
    this.putAway();
    this.state.approach = null;
    this.send({ type: "talk", npc }, { npc, walks });
  }

  /** Orders a walk to where the person stands, and talks to them when the player is close enough. */
  walkUpTo(npc: string, orders = 0): void {
    const them = this.view?.people.find((p) => p.id === npc);
    if (them === undefined || !this.playing) return;
    this.putAway();
    this.state.approach = { npc, orders, lastTick: this.tick };
    this.orderApproach(them.x, them.y);
    this.client.touch();
  }

  private orderApproach(x: number, y: number): void {
    const approach = this.state.approach;
    if (approach === null) return;
    approach.orders++;
    approach.lastTick = this.tick;
    this.state.destination = { x, y, place: null, walking: false };
    this.send({ type: "move", x, y }, { approach: true });
  }

  leave(): void {
    this.send({ type: "leave" });
  }

  ask(topic: string, subject: Name): void {
    const partner = this.state.talk?.npc;
    const again = partner !== undefined && this.flows.askedOf(partner).has(topic);
    if (partner !== undefined) this.flows.noteAsked(partner, topic);
    let speech: MessageKey | undefined;
    if (topic === "li_er") {
      if (partner === "li_er") speech = again ? "talk.you.askHimAgain" : "talk.you.askHim";
      else if (again) speech = "talk.you.askLiErAgain";
      else if (partner === "li_laotai") speech = "talk.you.askSon";
      else if (partner === "cha_laoban") speech = "talk.you.askTea";
      else if (partner === "zhou_huoji") speech = "talk.you.askClerk";
      else speech = "talk.you.askLiEr";
    }
    this.send({ type: "ask", topic }, { subject, ...(speech === undefined ? {} : { speech }), ...this.addressee() });
  }

  /** Gives one of the small things of the day to the person talked to. `subject` names it for the lines of the talk. */
  gift(item: string, subject: Name): void {
    this.send({ type: "gift", item }, { subject, ...this.addressee() });
  }

  /**
   * Whom an act of a talk is addressed to: the person named in its fields, else the person talked to, so that a refusal can say who
   * said no ("李大没答应"). Nothing outside a talk.
   */
  private addressee(fields: Record<string, unknown> = {}): { npc?: string } {
    const npc = typeof fields.npc === "string" && fields.npc !== "" ? fields.npc : this.state.talk?.npc;
    return npc === undefined ? {} : { npc };
  }

  /** Opens the card of the hearts of a person, where the player pressed their hearts. */
  openHearts(npc: string): void {
    if (this.state.heartsOpen === npc) return;
    this.state.heartsOpen = npc;
    this.client.touch();
  }

  closeHearts(): void {
    if (this.state.heartsOpen === null) return;
    this.state.heartsOpen = null;
    this.client.touch();
  }

  askSource(entry: string, subject: Name): void {
    this.send({ type: "ask_source", entry }, { subject, ...this.addressee() });
  }

  listen(): void {
    this.send({ type: "listen" });
  }

  look(at: string): void {
    this.send({ type: "look", at, ...(at === "t_he_boat" ? { boat: "view" } : {}) });
  }

  confirmBoat(boat: "side" | "clear"): void {
    if (this.state.boatInspection?.mode === "inspect") this.send({ type: "look", at: "t_he_boat", boat });
  }

  reviewBoat(entry: string): void {
    this.state.boatInspection = { mode: "review", entry };
    this.touch();
  }

  closeBoat(): void {
    this.state.boatInspection = null;
    this.touch();
  }

  openTonight(): void {
    if (!this.playing) return;
    this.state.tonightOpen = true;
    this.touch();
  }

  closeTonight(): void {
    if (!this.state.tonightOpen) return;
    this.state.tonightOpen = false;
    this.touch();
  }

  rally(): void {
    this.send({ type: "rally" });
  }

  /** A button that calls for helpers. The call is confirmed first. Where it cannot be made now it is sent as it is, and the core says why. */
  askRally(): void {
    if (readVerbs(this.view?.hud ?? {}).has("rally")) this.askFirst({ act: "rally" });
    else this.rally();
  }

  /** Puts up the confirm of an act. */
  askFirst(confirm: Confirm): void {
    if (this.readOnly) return;
    this.state.confirm = confirm;
    this.client.touch();
  }

  /** The player says yes to the act that waits. */
  confirmAct(): void {
    const waiting = this.state.confirm;
    if (waiting === null) return;
    this.state.confirm = null;
    if (waiting.act === "rally") this.rally();
    else this.other("speak", waiting.body, waiting.name);
    this.client.touch();
  }

  /** The player says not now, or the act cannot be made any longer. */
  dismissConfirm(): void {
    if (this.state.confirm === null) return;
    this.state.confirm = null;
    this.client.touch();
  }

  /**
   * An action that the town offers as a choice (telling, entrusting, promising, speaking): the fields
   * of its body are the town's own, and `subject` names it for the lines of the talk.
   */
  other(verb: string, fields: Record<string, unknown>, subject?: Name): void {
    this.send({ ...fields, type: verb }, { ...(subject === undefined ? {} : { subject }), ...this.addressee(fields) });
  }

  // --- The page ---------------------------------------------------------------------------

  /** The player has looked at the notebook: what was new in it is not new any more. */
  markSeen(): void {
    if (this.state.fresh.length === 0) return;
    this.state.fresh = [];
    this.client.touch();
  }

  showEnding(open: boolean): void {
    this.state.endingOpen = open;
    this.client.touch();
  }

  dismissNote(id: number): void {
    this.state.notes = this.state.notes.filter((n) => n.id !== id);
    this.client.touch();
  }

  note(kind: PlayNote["kind"], key: MessageKey, values: NoteValues = {}, reason: string | null = null): void {
    const id = this.noteId++;
    this.state.notes.push({ id, kind, key, values, reason });
    if (this.state.notes.length > MAX_NOTES) this.state.notes.shift();
    setTimeout(() => {
      if (!this.state.notes.some((n) => n.id === id)) return;
      this.state.notes = this.state.notes.filter((n) => n.id !== id);
      this.client.touch();
    }, NOTE_MS);
  }

  // --- What comes back --------------------------------------------------------------------

  private onMessage(message: HostToPage): void {
    if (message.type === "reset") {
      this.putAway();
      this.turn = noTurn();
      this.state = fresh();
      this.flows.reset();
      this.guide.reset();
      this.skip.reset();
      this.director.reset();
      this.album.reset();
      this.eggs.reset();
      this.autosave.reset();
      this.frameEvents = [];
      this.view = null;
      this.knownEntries = null;
      this.sent.clear();
      this.lastAction = "";
      this.lastAsked = null;
      this.epoch++;
      this.asked = false;
      this.cloud = null;
      return;
    }
    if (message.type === "loaded") {
      // The game was rebuilt from a save, and the frame of its last tick has come. What the page kept with the save comes back.
      this.putAway();
      this.flows.restore(message.info.page);
      this.album.restore(message.info.page);
      this.eggs.restore(message.info.page);
      const entries = readNotebook(this.view?.raw ?? {}) ?? [];
      this.state.clerk = readClerk(message.info.page?.clerk, this.view?.time.day ?? 0, entries);
      this.state.caseNotes = readCaseNotes(message.info.page?.caseNotes, entries.flatMap((e) => e.observations ?? []));
      this.skip.reset();
      this.client.touch();
      return;
    }
    if (message.type === "ending") {
      if (message.ending !== null) this.takeEnding(message.ending);
      return;
    }
    if (message.type === "notice") {
      if (message.code === "thinking") this.onThinking();
      return;
    }
    if (message.type !== "frame") return;
    const view = readFrame(message.frame);
    this.view = view;
    this.tick = message.tick;
    this.frameEvents = message.events;
    this.turn = { ...noTurn(), actor: this.actorOf(message.events) };
    const declined = new Set<string>();
    for (const event of message.events) this.onEvent(event, view, declined);
    this.afterFrame(view, message.tick);
    this.writeCame();
  }

  /** The act of the talk that the core took in this frame, and whom it was made with, or null where there is none. */
  private actorOf(events: readonly CoreEvent[]): Turn["actor"] {
    for (const event of events) {
      if (event.kind !== "action_ack" || event.result !== "applied" || typeof event.action_id !== "string") continue;
      const meta = this.sent.get(event.action_id);
      if (meta === undefined || meta.silent === true || meta.subject === undefined || TALK_ACTS[meta.type] === undefined) continue;
      const npc = meta.npc ?? this.state.talk?.npc;
      if (npc !== undefined) return { npc, type: meta.type, flow: meta.flow };
    }
    return null;
  }

  /**
   * Whether the line of the act of this frame says what came of an event, in which case no note over the map says it again. What the core did
   * for a request or a promise is in its result (`Flows.onApplied`). What came to the person that any other act of the talk was made with, and
   * bad news of them after a request, goes under its line.
   */
  private written(event: CoreEvent, dealing: Dealing): boolean {
    const actor = this.turn.actor;
    if (actor === null) return false;
    if (actor.flow === "request" && (actor.type === "entrust" || actor.type === "promise") && dealing.kind === "info") return true;
    if (event.npc !== actor.npc && event.listener !== actor.npc) return false;
    this.turn.facts.push({ key: dealing.key, values: dealing.values, ...(dealing.kind === "bad" ? { bad: true } : {}), ...(dealing.named === undefined ? {} : { named: dealing.named }) });
    return true;
  }

  /** Whether the request that the core took in this frame was made with this person, so that its result says that they agreed. */
  requested(npc: string): boolean {
    const actor = this.turn.actor;
    return actor !== null && actor.flow === "request" && actor.type === "entrust" && actor.npc === npc;
  }

  /** Writes under its line what the events of the frame made of the talk: what the core did for the act, and the hearts that moved. */
  private writeCame(): void {
    const { facts, line, hearts } = this.turn;
    this.turn = noTurn();
    if (facts.length === 0 && hearts.length === 0) return;
    const record = this.state.talk ?? this.state.gone;
    if (record === null) {
      // The talk is over, so there is no line to write under: the news is a note as it was.
      for (const fact of facts) this.note(fact.bad === true ? "bad" : "info", fact.key, fact.values);
      return;
    }
    const moved = hearts.filter((heart) => heart.npc === record.npc).map(({ delta, why }) => ({ delta, why }));
    if (facts.length === 0 && moved.length === 0) return;
    const under = line ?? [...record.lines].reverse().find((l) => l.who === "you" || l.parting !== true) ?? null;
    const came: Came = under === null ? (record.openingCame ??= {}) : (under.came ??= {});
    if (facts.length > 0) came.facts = [...(came.facts ?? []), ...facts];
    if (moved.length > 0) came.hearts = [...(came.hearts ?? []), ...moved];
  }

  /** The line of the person that is on show over their head, as a value to tell a new line from it. */
  private lineOf(npc: string): string {
    const said = this.view?.bubbles.find((b) => b.npc === npc && this.tick < b.until);
    return said === undefined ? "" : JSON.stringify(said.text);
  }

  /** A reply is slow to come: say so while the talk lasts, until the person speaks or a few seconds have gone. */
  private onThinking(): void {
    const talk = this.state.talk;
    if (talk === null) return;
    const thinking = { npc: talk.npc, shown: this.lineOf(talk.npc) };
    this.state.thinking = thinking;
    this.client.touch();
    setTimeout(() => {
      if (this.state.thinking !== thinking) return;
      this.state.thinking = null;
      this.client.touch();
    }, THINKING_MS);
  }

  /**
   * Takes in an ending that the host sent. A whole one (with a reveal) is shown and kept, and replaces the
   * compact one the page has shown from a frame. The page does not hold the world for it: that is for an
   * ending that comes as an event.
   */
  private takeEnding(raw: Record<string, unknown>): void {
    const ending = readEnding(raw);
    if (ending.id === "") return;
    const had = this.state.ending;
    if (had !== null && (had.reveal !== null || ending.reveal === null)) return;
    this.state.ending = ending;
    if (had === null) this.openEnding(ending);
    this.client.touch();
  }

  /** The ending is known for the first time: its page opens, after the show of the last night if there is one (`director.ts`), which opens it when it is over. */
  private openEnding(ending: EndingView): void {
    this.state.endingOpen = false;
    if (!this.director.beginEnding(ending)) this.state.endingOpen = true;
  }

  /** Asks the host, once for each game, for the whole ending when the page has seen only the frame's. */
  private askForEnding(): void {
    if (this.asked) return;
    this.asked = true;
    const epoch = this.epoch;
    this.client.call<unknown>({ op: "ending" }).then(
      (ending) => {
        if (epoch === this.epoch && isRecord(ending)) this.takeEnding(ending);
      },
      () => undefined, // the host cannot say, and the page keeps the label and the numbers it has
    );
  }

  nameOf(id: string): Name {
    const scene = this.scene;
    const person = scene?.cast.find((p) => p.id === id);
    if (person !== undefined) return person.name;
    if (scene?.player?.id === id) return scene.player.name;
    const place = scene?.places.find((p) => p.id === id);
    if (place !== undefined) return place.name;
    const thing = scene?.player?.things.find((t) => t.id === id);
    if (thing !== undefined) return thing.name;
    return { zh: id, en: id };
  }

  private onEvent(event: CoreEvent, view: ViewFrame, declined: Set<string>): void {
    if (!this.readOnly && (event.kind === "clarified" || event.kind === "told" || event.kind === "stated")) {
      const repeated = event.kind === "stated" && this.slice.statement?.parts.some(p => p.part === "rumour" && p.chosen === "grew");
      this.state.clerk = hearClerk(this.state.clerk, event, view.time.day, readNotebook(view.raw) ?? [], repeated);
    }
    switch (event.kind) {
      case "action_ack":
        this.onAck(event, view, declined);
        break;
      case "talk_start":
        if (typeof event.npc === "string") {
          this.putAway();
          this.state.confirm = null;
          // Whoever the player was sent to, they have come to them: the lead is followed.
          this.flows.dropLead(event.npc);
          // The words the person has on show as the talk opens are their greeting. The bar says them too.
          const greeting = view.bubbles.find((b) => b.npc === event.npc && this.tick < b.until);
          this.state.talk = { npc: event.npc, lines: [], leavesAt: readLeavesAt(event.leaves_at), ...(greeting === undefined ? {} : { opening: greeting.text }) };
          // What the page had somebody say over the map is put away for a talk, and the slip of the riddle lantern with it.
          this.eggs.hush();
          this.eggs.closeRiddle();
        }
        break;
      case "replied": {
        // The person has said the line the player was waiting for. It ends the wait even if the line is the one they said before.
        if (this.state.thinking !== null && this.state.thinking.npc === event.npc) this.state.thinking = null;
        const text = readWords(event.text);
        this.turn.said = typeof event.npc === "string" && text !== null ? { npc: event.npc, text } : null;
        break;
      }
      case "answered":
        this.onAnswered(event, view);
        this.flows.onEvent(event);
        break;
      case "talk_end": {
        const talk = this.state.talk;
        this.state.talk = null;
        this.state.thinking = null;
        // A person who had to go leaves what was said on the sheet, until the player puts it away. A recording goes on.
        if (event.reason === "timeout" && !this.readOnly && talk !== null && event.npc === talk.npc) this.keepGone(talk, view);
        break;
      }
      case "declined":
        if (typeof event.npc === "string") {
          declined.add(event.npc);
          const reason = event.reason === "asleep" ? "asleep" : "busy";
          this.note("refused", reason === "asleep" ? "ack.talk.asleep" : "ack.talk.busy", { name: this.nameOf(event.npc) }, reason);
        }
        break;
      case "arrived": {
        const d = this.state.destination;
        if (d !== null && d.x === event.x && d.y === event.y) this.state.destination = null;
        break;
      }
      case "look_start":
        if (typeof event.at === "string") this.note("info", "note.looking", { what: this.nameOf(event.at) });
        break;
      case "boat_view":
        if (!this.readOnly && typeof event.scratched === "boolean") {
          this.state.boatInspection = { mode: "inspect", scratched: event.scratched };
        }
        break;
      case "inspected": {
        if (!this.readOnly && event.at === "t_he_boat" && Array.isArray(event.found)) {
          const ids: unknown[] = Array.isArray(event.entries) ? event.entries : [];
          const entry = event.found.includes("e_boat_scratches") ? ids.find((id): id is string => typeof id === "string") ?? null : null;
          this.state.boatInspection = { mode: "recorded", entry };
          break;
        }
        const written = Array.isArray(event.entries) ? event.entries.length : 0;
        this.note("info", written > 0 ? "note.inspected.some" : "note.inspected.none", { n: countName(written) });
        break;
      }
      case "heard":
        if (typeof event.speaker === "string" && typeof event.listener === "string") {
          this.note("info", event.new === true ? "note.heard.new" : "note.heard.old", { speaker: this.nameOf(event.speaker), listener: this.nameOf(event.listener) });
        }
        break;
      case "rally":
        this.note("info", "note.rally");
        break;
      case "hearts": {
        // A heart moved: written in the talk, when it is the person talked to. Of anybody else's nothing is said: a speech in public moves the
        // hearts of everybody who heard it, and the card of each says what changed.
        const npc = typeof event.npc === "string" ? event.npc : "";
        const delta = typeof event.delta === "number" && Number.isFinite(event.delta) ? Math.trunc(event.delta) : 0;
        if (delta !== 0 && npc !== "" && (view.player?.talk?.npc === npc || this.state.talk?.npc === npc || this.state.gone?.npc === npc)) this.turn.hearts.push({ npc, delta, why: whyOf(event.why) });
        break;
      }
      case "budget_stage":
        // The budget crossed a limit, up or down: say what the gate does now.
        if (event.stage === 0 || event.stage === 1 || event.stage === 2) {
          this.note(event.stage === 0 ? "info" : "bad", `note.budget.${event.stage}` as const);
        }
        break;
      case "joined":
        this.joined.push(typeof event.npc === "string" ? event.npc : "");
        break;
      case "ending":
        this.putAway();
        this.state.ending = readEnding(event);
        this.openEnding(this.state.ending);
        this.state.talk = null;
        this.state.thinking = null;
        this.state.approach = null;
        this.state.destination = null;
        this.eggs.hush();
        this.eggs.closeRiddle();
        // The story is over. The town stays as it was until the player starts another game.
        this.client.pause();
        this.autosave.ending(view.time);
        break;
      default: {
        // What came of telling, entrusting, promising and speaking in public.
        const dealing = this.flows.dealingFor(event);
        if (dealing !== null && !this.written(event, dealing)) this.note(dealing.kind, dealing.key, dealing.values);
        this.sayAloud(event);
        // The events of the slice: a clarification, a task that changed, a promise, a delivery, the recap.
        this.flows.onEvent(event);
        this.guide.onEvent(event);
      }
    }
  }

  /**
   * What an event has people say aloud is played over the map (`aloud.ts`). The scene of the book that was seen and cannot be played is noted by
   * its title instead. What waits for the lines, such as the card that says the families are at peace, takes its turn when they are over.
   */
  private sayAloud(event: CoreEvent): void {
    const show = aloudShow(event, { nameOf: (id) => this.nameOf(id), hasPlace: (id) => this.scene?.places.some((p) => p.id === id) === true, lang: getLang() });
    if (show === null) return;
    const played = this.director.say({ ...show, end: () => this.guide.review() });
    if (played) this.turnToMap();
    else if (event.kind === "book_mended") this.note("info", "quarrel.scene.title");
  }

  private onAck(event: CoreEvent, view: ViewFrame, declined: Set<string>): void {
    const id = typeof event.action_id === "string" ? event.action_id : null;
    const meta = id === null ? undefined : this.sent.get(id);
    if (meta === undefined || event.result === "duplicate") return;
    if (id !== null) this.sent.delete(id);
    if (meta.silent === true) return;
    const reason = typeof event.reason === "string" ? event.reason : null;
    if (event.result === "rejected") {
      // A moving person can leave talking range before the host handles the greeting.
      // Only follow the latest click and keep the walk limit across late greetings.
      if (meta.type === "talk" && reason === "far" && id === this.lastAction && meta.npc !== undefined
          && meta.walks !== undefined && meta.walks < MAX_APPROACH_ORDERS && view.player?.talk === null
          && view.people.some((person) => person.id === meta.npc)) {
        this.walkUpTo(meta.npc, meta.walks);
        return;
      }
      const answered = meta.type === "entrust" && this.frameEvents.some((e) => e.kind === "entrusted" && e.npc === meta.npc);
      const line = answered && id !== null ? this.keepTalkExchange(meta, view, id, true) : null;
      // A request with a preview and a judgement show the answer where they were made, and not in a note over the map.
      const shown = meta.flow !== undefined && id !== null && this.flows.onRejected(meta.flow, id, reason);
      if (id !== null) this.writeResult(meta, view, id, line);
      if (!shown) this.refused(meta, reason, declined);
      return;
    }
    if (meta.type === "move" && this.state.destination !== null) this.state.destination.walking = true;
    const line = id === null ? null : this.keepTalkExchange(meta, view, id, true);
    if (line !== null) this.turn.line = line;
    if (meta.flow !== undefined && id !== null) this.flows.onApplied(meta.flow, id);
    if (id !== null) this.writeResult(meta, view, id, line);
  }

  /** Writes the answer to a request or a promise under its line, which is made, with no words of the person's, where they said none. */
  private writeResult(meta: Sent, view: ViewFrame, action: string, line: TalkLine | null): void {
    const request = this.flows.state.request;
    if (request === null || request.phase !== "result" || request.actionId !== action) return;
    const under = line ?? this.keepTalkExchange(meta, view, action, false);
    if (under === null) return;
    // This is the request that an earlier promise left to be asked again: the line of the promise no longer says so.
    if (request.verb === "entrust") {
      for (const { came } of this.recordOf(meta.npc)?.lines ?? []) {
        if (came?.result?.follow?.id === request.offer.id) came.result.follow = null;
      }
    }
    under.came = {
      ...under.came,
      result: { verb: request.verb === "promise" ? "promise" : "entrust", ok: request.ok, reason: request.reason, wording: request.wording, follow: request.ok ? (request.follow ?? null) : null, actionId: action },
      ...(request.facts.length > 0 ? { facts: request.facts } : {}),
      ...(request.cost === null || request.cost <= 0 ? {} : { minutes: request.cost }),
    };
    this.turn.line = under;
  }

  /** The talk whose lines an act made with this person goes into: the one that is on, or the one whose person has gone. */
  private recordOf(npc: string | undefined): TalkRecord | null {
    const { talk, gone } = this.state;
    if (npc === undefined) return talk;
    return talk?.npc === npc ? talk : gone?.npc === npc ? gone : null;
  }

  /**
   * What the person has said in answer to the act that is being read: the words the core gave with the answer, or the ones over their head. The
   * latter may be what they say as they have to go, which is not the answer.
   */
  private answerOf(talk: TalkRecord, view: ViewFrame): Name | null {
    const { said } = this.turn;
    if (said !== null && said.npc === talk.npc) return said.text;
    const shown = view.bubbles.find((b) => b.npc === talk.npc && this.tick < b.until);
    return shown === undefined || talk.lines.some((l) => l.who === "them" && l.parting === true && sameName(l.text, shown.text)) ? null : shown.text;
  }

  /**
   * Adds the lines of an act to the talk: what the player did, and what the person said, where `spoken` says that they answered. Returns the
   * line that what came of the act goes under, the person's where they have one, or null where the act is no line of a talk.
   */
  private keepTalkExchange(meta: Sent, view: ViewFrame, action: string, spoken: boolean): TalkLine | null {
    const act = TALK_ACTS[meta.type];
    const talk = this.recordOf(meta.npc);
    if (act === undefined || talk === null || meta.subject === undefined) return null;
    const lines: TalkLine[] = [{ who: "you", how: act, subject: meta.subject, ...(meta.speech === undefined ? {} : { speech: meta.speech }), ...(meta.words === undefined ? {} : { words: meta.words }) }];
    const said = spoken ? this.answerOf(talk, view) : null;
    this.turn.said = null;
    const parting = talk.lines.findIndex((l) => l.who === "them" && l.parting === true);
    if (said !== null) {
      const pointer = this.pointerOf(talk.npc);
      const wrote = meta.type === "ask" ? entryOfAnswer(this.frameEvents as ReadonlyArray<Record<string, unknown>>, talk.npc) : null;
      const waits = view.player?.thinking === talk.npc;
      lines.push({ who: "them", text: said, action, verb: meta.type, waits, ...(pointer === null ? {} : { points: [pointer] }), ...(wrote === null ? {} : { entry: wrote }) });
    }
    const under = lines[lines.length - 1] ?? null;
    if (under !== null && meta.minutes !== undefined && meta.minutes > 0) under.came = { minutes: meta.minutes };
    talk.lines.splice(parting < 0 ? talk.lines.length : parting, 0, ...lines);
    return under;
  }

  /**
   * The reply of a model to an act has come (`answered`). It goes to the line of the talk that answers that act or, where the event
   * names none, to the one line of this kind of act that waits for a reply: a sentence more after its words, or the words the person
   * has on show now in place of them. A reply that comes after the person has gone goes to its line too.
   */
  private onAnswered(event: CoreEvent, view: ViewFrame): void {
    const talk = this.recordOf(typeof event.npc === "string" ? event.npc : "");
    if (talk === null) return;
    const theirs = talk.lines.filter((line): line is TheirLine => line.who === "them");
    let line: TheirLine | undefined;
    if (typeof event.action === "string") line = theirs.find((l) => l.action === event.action);
    else {
      const waiting = theirs.filter((l) => l.waits && l.verb === event.verb);
      line = waiting.length === 1 ? waiting[0] : undefined;
    }
    if (line === undefined) return;
    if (event.result === "line") {
      const tail = readWords(event.tail);
      if (tail !== null) line.tail = tail;
      else {
        const said = this.answerOf(talk, view);
        if (said !== null) line.text = said;
        const entry = Array.isArray(event.entries) ? event.entries[0] : undefined;
        if (typeof entry === "string") line.entry = entry;
      }
    }
    line.waits = false;
  }

  /**
   * The person had to go: what was said stays on the sheet, with their parting words as its last line, and the page holds the world until the
   * sheet is put away.
   */
  private keepGone(talk: TalkRecord, view: ViewFrame): void {
    const said = view.bubbles.find((b) => b.npc === talk.npc && this.tick < b.until);
    const last = [...talk.lines].reverse().find((l): l is TheirLine => l.who === "them");
    if (said !== undefined && !(last !== undefined && sameName(last.text, said.text))) talk.lines.push({ who: "them", text: said.text, action: "", verb: "leave", waits: false, parting: true });
    this.state.gone = talk;
    this.hold.set("talk-gone", true);
  }

  /**
   * The person a reply sends the player to ("I don't know, but I heard Zhou Erlang speak of it. Go and ask."): the id that the
   * event `asked` of the answer carries as `pointer`, only for an answer that points the way. The line itself names the person in
   * words and is never read for it.
   */
  private pointerOf(partner: string): string | null {
    const asked = this.frameEvents.find((e) => e.kind === "asked" && e.npc === partner);
    return asked !== undefined && typeof asked.pointer === "string" && asked.pointer !== "" ? asked.pointer : null;
  }

  private refused(meta: Sent, reason: string | null, declined: Set<string>): void {
    if (meta.type === "move") {
      this.state.destination = null;
      if (meta.approach === true) this.state.approach = null;
    }
    const why = reason ?? "unknown";
    // A person who will not talk has been noted already, from the event that says so.
    if (meta.type === "talk" && meta.npc !== undefined && declined.has(meta.npc)) return;
    const values: NoteValues = { reason: why };
    if (meta.npc !== undefined) values.name = this.nameOf(meta.npc);
    this.note("refused", refusalKey(meta.type, why), values, why);
  }

  private afterFrame(view: ViewFrame, tick: number): void {
    const state = this.state;
    const me = view.player;

    // The notebook: what is new in it since the last frame.
    const entries = readNotebook(view.raw);
    this.flows.afterFrame(entries === null ? null : new Set(entries.map((e) => e.id)));
    this.guide.afterFrame(view, tick);
    this.director.afterFrame(view.raw);
    if (entries !== null) {
      const ids = entries.map((e) => e.id);
      if (this.knownEntries !== null) {
        const added = ids.filter((id) => !this.knownEntries?.has(id) && !state.fresh.includes(id));
        if (added.length > 0) state.fresh.push(...added);
      }
      this.knownEntries = new Set(ids);
    }

    // The cloud: said once when the host says it cannot be reached, and once when it can be again.
    const cloud = view.hud.cloud;
    if (typeof cloud === "boolean") {
      if (this.cloud !== null && cloud !== this.cloud) this.note(cloud ? "info" : "bad", cloud ? "note.cloudUp" : "note.cloudDown");
      this.cloud = cloud;
    }

    // The festival: those who joined in this frame, in one line.
    if (this.joined.length > 0) {
      const names = this.joined.filter((id) => id !== "").map((id) => this.nameOf(id));
      this.joined = [];
      const shown = names.slice(0, 2);
      if (shown.length > 0) {
        const rest = names.length - shown.length;
        const list: Name = { zh: shown.map((n) => n.zh).join("、"), en: shown.map((n) => n.en).join(", ") };
        this.note("info", rest > 0 ? "note.joinedMore" : "note.joined", { names: list, n: countName(rest) });
      }
    }

    // The talk the frame says is on.
    if (me?.talk != null) {
      this.putAway();
      if (state.talk === null || state.talk.npc !== me.talk.npc) state.talk = { npc: me.talk.npc, lines: [], leavesAt: me.talk.leavesAt };
      // The hour at which the person has to go is the frame's to say, in each frame.
      else state.talk.leavesAt = me.talk.leavesAt;
    } else if (state.talk !== null) {
      state.talk = null;
    }
    this.flows.afterTalk();
    // Nobody is thinking: no line of the talk waits for a reply any more.
    if (!me?.thinking) for (const line of state.talk?.lines ?? []) if (line.who === "them") line.waits = false;

    // The walk: done when the player is where they were sent, or has stopped.
    const dest = state.destination;
    if (dest !== null && me != null && ((me.x === dest.x && me.y === dest.y) || (dest.walking && me.activity !== "walk"))) state.destination = null;

    // Walking up to someone: talk when close enough, and walk on when they have moved away.
    const approach = state.approach;
    if (approach !== null) {
      const them = view.people.find((p) => p.id === approach.npc);
      if (me == null || them === undefined || me.talk != null) {
        state.approach = null;
      } else if (cellDistance(me, them) <= TALK_RANGE) {
        this.talk(approach.npc, approach.orders);
      } else if (me.activity !== "walk" && tick - approach.lastTick >= APPROACH_GAP) {
        if (approach.orders >= MAX_APPROACH_ORDERS) state.approach = null;
        else this.orderApproach(them.x, them.y);
      }
    }

    // The line that says a reply is slow ends when the person speaks again or the talk is over.
    if (state.thinking !== null && (state.talk?.npc !== state.thinking.npc || this.lineOf(state.thinking.npc) !== state.thinking.shown)) state.thinking = null;

    // A game that ended before the page was watching (a game that was loaded, a connection that came back):
    // the host has sent the whole ending, and if it has not come yet the frame has the ending without its
    // reveal, which says how the night went, and the host is asked for the rest. A frame that carries no
    // ending has the id in the numbers only.
    if (state.ending === null) {
      const known = view.ending;
      const id = view.hud.ending;
      if (known !== null && typeof known.ending === "string" && known.ending !== "") {
        state.ending = readEnding(known);
        this.openEnding(state.ending);
        if (state.ending.reveal === null) this.askForEnding();
      } else if (typeof id === "string" && id !== "") {
        state.ending = endingFromHud(id, view.hud);
        this.openEnding(state.ending);
      }
    }

    // The small secrets of the town: what was said over the map is put away when its time is up, and the manager who stands still is counted.
    this.eggs.afterFrame(view);

    // A run that skips to the next thing ends when there is something to do.
    this.skip.afterFrame();
    // The morning (at its paper), or the ending that came in this frame: the game is saved, now that the frame has been read whole (the paper is kept with the save).
    // The paper is in the frame of the call that made it, whether or not the core had anything to recap (the event `recap` says it did).
    this.autosave.afterFrame(
      view.time,
      this.slice.gazette !== null || this.frameEvents.some((event) => event.kind === "recap"),
    );
    void this.autosave.flush();
  }

  /** Says for a few seconds that the game was saved by itself. */
  private noteSaved(mark: AutoMark): void {
    this.saveMade();
    this.state.saved = mark;
    this.client.touch();
    setTimeout(() => {
      if (this.state.saved !== mark) return;
      this.state.saved = null;
      this.client.touch();
    }, SAVED_MS);
  }

  /** A save was made, by the page or by the player: a notice of a save that failed is over, and the next failure is news again. */
  private saveMade(): void {
    this.saveNotices.made();
    if (this.state.saveFailed === null) return;
    this.state.saveFailed = null;
    this.client.touch();
  }

  /**
   * A save of the page's own could not be made. The notice goes over the map for each kind of failure until a save is made. It may have to wait behind a
   * card, and a game that is begun or loaded while it waits takes it away: a kind counts as told only when the notice was on screen (`saveFailureTold`),
   * so what nobody saw is told when it comes again.
   */
  private noteSaveFailed(err: unknown): void {
    const kind = failureOf(err);
    if (!this.saveNotices.due(kind)) return;
    this.state.saveFailed = kind;
    this.client.touch();
  }

  /**
   * The notice of a failed save was on screen, over the map or in the open menu, which says what came of a save the player asked for: the player was
   * told, and the same kind is not told again until a save has been made.
   */
  saveFailureTold(kind: SaveFailure): void {
    this.saveNotices.told(kind);
  }

  /** The player puts the notice of a failed save away, which they could do only with it on screen. The same kind does not come back until a save has been made. */
  dismissSaveFailure(): void {
    if (this.state.saveFailed === null) return;
    this.saveNotices.told(this.state.saveFailed);
    this.state.saveFailed = null;
    this.client.touch();
  }

  /** The player saves the game from the menu. A save that cannot be made is thrown, for the menu to say so where it says what came of a save. */
  async saveByHand(name?: string): Promise<SaveMeta> {
    const meta = await this.client.save(name);
    this.saveMade();
    return meta;
  }
}
