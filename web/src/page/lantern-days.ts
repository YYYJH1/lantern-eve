export const OBJECTS = ["cloth", "horse", "tassel"] as const;
export type ObjectId = typeof OBJECTS[number];
export const isObject = (id: unknown): id is ObjectId => OBJECTS.some(key => id === key);

/** The five days have their own clock. A bookmark contains only the opening draw and the player's moves. */
export const routes = ["apprentice", "child", "clerk", "maker"] as const;
export type Route = typeof routes[number];
export const places = ["room", "bank", "store", "loft"] as const;
export type Place = typeof places[number];
const hiding: Record<Route, Place> = { apprentice: "room", child: "bank", clerk: "store", maker: "loft" };
type Visit = "granny" | "carpenter";
type Alibi = "afu" | "shitou" | "both";
type Err = "timing" | "pair" | "alibi" | "identify" | "object";
/** What the notebook can hold. Each record can be put to whoever hid the lantern. */
export type RecordId = ObjectId | Visit | "lamp" | "lock" | "gong" | "watch" | "tea";
/** The two records that break the story told about each hiding place, in either order. */
export const breaks: Record<Place, readonly [RecordId, RecordId]> = {
  room: ["watch", "carpenter"], bank: ["watch", "granny"], store: ["watch", "tea"], loft: ["watch", "lamp"],
};
/** The minutes it costs to put a record that does not fit. At 0 the player may try them all. */
export const MISSED = 15;
/** The minutes that calling on a neighbour takes. */
export const VISIT_MINUTES = 90;
export type Move = ObjectId | Visit | Alibi | Place | "bamboo" | "wood" | "reserve" | "arrange" | "register" | "delivery" | "light" | "examine"
  | "closing" | "lock" | "gong" | "stall" | "dawn" | "inspect" | "ask" | "quote-lamp" | `quote-${ObjectId}` | "visit" | "back"
  | "clear" | "defer" | "promise" | "decline" | "stock" | "order" | "hands" | "tea" | "watch" | "answer"
  | "recall" | "twenty" | "forty" | "strike" | "identify" | "object" | "own" | "report" | "finish" | "honour" | "parade"
  | "press" | `press-${RecordId}` | "leave" | "preview" | "previewDawn" | "previewSearch";
export const at = (day: number, hour: number, minute = 0) => (day - 1) * 1440 + hour * 60 + minute;
export const dayOf = (time: number) => Math.floor(time / 1440) + 1;
export function hourOf(time: number) {
  const digits = (n: number) => String(n).padStart(2, "0");
  return digits(Math.floor(time / 60) % 24) + ":" + digits(time % 60);
}

export const bell = at(2, 23);
export const takenAt = (route: Route) => at(2, 23, route === "maker" ? 20 : 40);
const stages = ["materials", "delivered", "lighting", "closing", "locked", "bell", "empty", "morning", "visits",
  "challenge", "offer", "work", "confront", "timing", "reply", "morning5", "ending"] as const;
export type Stage = typeof stages[number];
export interface LanternDays {
  /** Which rules this game is played by. A game keeps the edition it began with. */
  edition: 1 | 2;
  route: Route;
  time: number;
  stage: Stage;
  moves: Move[];
  seen: ObjectId[];
  asked: ObjectId[];
  selected: ObjectId | null;
  doubt: Err | null;
  paired: boolean;
  found: Place | null;
  notice: Move | null;
  /** The records that have broken a claim, in the order they were put. */
  hits: RecordId[];
  /** The records put to no purpose. Each can be tried once. */
  misses: RecordId[];
  /** How the question at the door was answered: by the person, by the manager for them, or not yet. */
  told: "own" | "tell" | "open" | null;
}

export function beginDays(route: Route, edition: 1 | 2 = 2): LanternDays {
  return { edition, stage: "materials", route, time: at(1, 8), moves: [], seen: [], asked: [], selected: null, doubt: null,
    paired: false, found: null, notice: null, hits: [], misses: [], told: null };
}
export const gone = (s: LanternDays) => s.time >= takenAt(s.route);
export const visited = (s: LanternDays) => s.moves.includes("carpenter") && s.moves.includes("granny");
export const atBell = (s: LanternDays): Alibi | null => !visited(s) ? null :
  s.route === "apprentice" ? "shitou" : s.route === "child" ? "afu" : "both";
export const outcome = (s: LanternDays) => s.found ? s.moves.includes("finish") ? "both" : "original" :
  s.moves.includes("finish") ? "spare" : "neither";
export const paid = (s: LanternDays) => !s.moves.includes("promise") ? "free" : s.moves.includes("honour") ? "kept" : "broken";
export const confessed = (s: LanternDays) => s.hits.length === 2;
/** The lantern is back and the person who hid it has not told how. */
export const unsettled = (s: LanternDays) => s.edition === 2 && s.found !== null && !confessed(s);

/** The notebook as it is laid out for a question: the teahouse and the watchman on top, then the newest first, the lamp last. */
export function held(s: LanternDays): RecordId[] {
  const did = (m: Move) => s.moves.includes(m);
  const list: RecordId[] = [];
  if (did("tea") || did("stall")) list.push("tea");
  if (did("watch")) list.push("watch");
  list.push(...s.moves.filter((m): m is Visit => m === "granny" || m === "carpenter").reverse());
  list.push(...s.asked.filter(id => !s.seen.includes(id)).reverse());
  if (did("gong")) list.push("gong");
  if (did("lock")) list.push("lock");
  list.push(...[...s.seen].reverse(), "lamp");
  return list;
}

/** Whether the ribs can still be bound today, with the stock and the order that have to come first. */
export function canHelp(s: LanternDays) {
  const did = (m: Move) => s.moves.includes(m);
  if (s.stage !== "work" || did("hands")) return false;
  let time = s.time;
  if (!did("order")) {
    if (!did("stock")) {
      time += (did("reserve") ? 1 : 3) * 60;
      if (time > at(4, 13)) return false;
    }
    time += 120;
    if (time > at(4, 15)) return false;
  }
  return time + 180 <= at(4, 18);
}

type Work = "press" | "stock" | "order" | "hands" | "tea" | "watch" | Place | "finish" | "honour";
export type Activity = { id: Work; start: number; end: number; close: number; late: boolean };

/** Searching and helping use the same hours. Each closing hour is the latest return, not the latest departure. */
export function activities(s: LanternDays): Activity[] {
  const work: Activity[] = [];
  const did = (m: Move) => s.moves.includes(m);
  function put(id: Work, minutes: number, close: number, start: number) {
    work.push({ id, start, end: start + minutes, close, late: start + minutes > close });
  }
  function add(id: Work, hours: number, close: number, opens = 0) {
    if (!did(id)) put(id, hours * 60, close, Math.max(opens, s.time));
  }
  // Going back to the person costs nothing on the afternoon of the search, nor straight after leaving.
  if (unsettled(s) && (s.stage === "work" || s.stage === "morning5")) {
    const free = s.stage === "work" || s.moves.at(-1) === "leave";
    put("press", free ? 0 : 30, s.stage === "work" ? at(4, 19) : at(5, 12), s.time);
  }
  const tea = () => add("tea", did("arrange") ? 0 : 1, s.stage === "work" ? at(4, 18) : at(5, 12),
    did("arrange") ? 0 : at(dayOf(s.time), 10));
  if (s.stage === "work") {
    if (!did("stock")) add("stock", did("reserve") ? 1 : 3, at(4, 13));
    else if (!did("order")) add("order", 2, at(4, 15));
    else add("hands", 3, at(4, 18));
    tea();
    add("watch", 1, at(4, 18), at(4, s.edition === 2 && did("gong") ? 13 : 15));
    if (did("watch") && !s.found) for (const p of places) add(p, 1.5, at(4, 19));
  }
  if (s.stage === "morning5") {
    if (s.edition === 2 && !confessed(s)) tea();
    if (did("order")) add("finish", did("hands") ? 1 : 4, at(5, 12));
    if (did("promise")) add("honour", did("register") ? 0 : 1, at(5, 12));
  }
  return work;
}

export function stepDays(s: LanternDays, move: Move): LanternDays {
  const did = (m: Move) => s.moves.includes(m);
  const second = s.edition === 2;
  const take = (patch: Partial<LanternDays> = {}): LanternDays =>
    ({ ...s, moves: [...s.moves, move], notice: move, doubt: null, ...patch });
  const go = (stage: Stage, time: number) => take({ stage, time });
  if (s.doubt) {
    if (move !== "back") return s;
    const moves = s.moves.slice(0, -1);
    return { ...s, moves, doubt: null, notice: moves.at(-1) ?? null };
  }
  switch (s.stage) {
    case "materials":
      if (move === "preview" && !second && !s.moves.length) return go("lighting", at(2, 17, 30));
      if ((move === "bamboo" || move === "wood") && !did(move)) return take({ time: s.time + 120 });
      if (!did("bamboo") || !did("wood")) break;
      if ((move === "reserve" || move === "arrange" || move === "register") &&
        !did("reserve") && !did("arrange") && !did("register")) return take({ time: s.time + 180 });
      if (move === "delivery") return go("delivered", at(2, 8));
      break;
    case "delivered": if (move === "light") return go("lighting", at(2, 17, 30)); break;
    case "lighting":
      if (move === "examine" && !did(move)) return take();
      if (move === "closing" && did("examine")) return go("closing", at(2, 21));
      break;
    case "closing":
      // Early bookmarks jumped from closing to dawn. They cannot testify about the front door.
      if (move === "previewDawn" && did("preview") && s.seen.length)
        return take({ stage: "empty", time: at(3, 6), selected: null });
      if (isObject(move) && s.selected !== move) {
        // Preserve the order of first sightings and only the final inspection.
        const seen = [...new Set([...s.seen, move])];
        const moves = [...s.moves.slice(0, s.moves.indexOf("closing") + 1), ...seen];
        if (seen.at(-1) !== move) moves.push(move);
        return take({ selected: move, seen, moves });
      }
      if (move === "lock") return take({ stage: "locked", time: at(2, 22), selected: null });
      break;
    case "locked": if (move === "gong" || (move === "stall" && second)) return go("bell", bell); break;
    case "bell": if (move === "dawn") return go("empty", at(3, 6)); break;
    case "empty": if (move === "inspect" && gone(s)) return go("morning", at(3, 8)); break;
    case "morning": {
      if (isObject(move) && move !== s.selected) {
        // Rebuild the paid interviews. Changing the object also retracts a previous pairing.
        const moves = s.moves.slice(0, s.moves.indexOf("inspect") + 1);
        for (const item of s.asked) moves.push(item, "ask");
        if (s.asked.at(-1) !== move) moves.push(move);
        return take({ selected: move, paired: false, moves, notice: moves.at(-1)! });
      }
      const id = s.selected;
      if (!id) break;
      if (s.paired) return move === "visit" ? go("visits", at(3, 10)) : s;
      const notes = [...s.seen, ...s.asked];
      if (move === "ask" && !notes.includes(id)) return take({ asked: [...s.asked, id], time: s.time + 30 });
      if (move === "quote-lamp" || notes.some(item => move === `quote-${item}`)) {
        return move === `quote-${id}` ? take({ paired: true }) : take({ doubt: "pair" });
      }
      break;
    }
    case "visits":
      if ((move === "granny" || move === "carpenter") && !did(move)) return take({ time: s.time + VISIT_MINUTES });
      if (visited(s) && (move === "afu" || move === "shitou" || move === "both")) {
        return move === atBell(s) ? go("challenge", at(3, 17)) : take({ doubt: "alibi" });
      }
      break;
    case "challenge":
      if (move === "previewSearch" && did("previewDawn")) return go("work", at(4, 8));
      if (move === "clear" || move === "defer") return go("offer", at(3, 18));
      break;
    case "offer":
      if (move === "promise" || move === "decline") return go("work", at(4, 8));
      break;
    case "work":
    case "morning5": {
      if (move === "recall" && !second && s.stage === "work" && s.found) return go("timing", at(4, 19));
      if (move === "answer" && s.stage === "work") return go("reply", at(4, 19));
      if (move === "parade" && s.stage === "morning5") return go("ending", at(5, 18));
      const job = activities(s).find(a => a.id === move && !a.late);
      if (!job) break;
      if (job.id === "press") {
        // Straight back after leaving, nothing has happened, and the bookmark keeps neither move.
        return s.moves.at(-1) === "leave" ? { ...s, stage: "confront", moves: s.moves.slice(0, -1), notice: s.moves.at(-2)! }
          : take({ stage: "confront", time: job.end });
      }
      const found = job.id === hiding[s.route] ? job.id : null;
      if (!found) return take({ time: job.end });
      return take({ time: job.end, found, stage: second ? "confront" : s.stage });
    }
    case "confront": {
      const home: Stage = dayOf(s.time) === 4 ? "work" : "morning5";
      if (move === "leave") return go(home, s.time);
      const record = held(s).find(id => move === `press-${id}`);
      if (!record || s.hits.includes(record) || s.misses.includes(record)) break;
      if (breaks[s.found!].includes(record)) {
        const hits = [...s.hits, record];
        return take({ hits, stage: hits.length === 2 ? home : "confront" });
      }
      const misses = [...s.misses, record];
      const close = home === "work" ? at(4, 19) : at(5, 12);
      if (s.time + MISSED <= close) return take({ misses, time: s.time + MISSED });
      return take({ misses, time: close, stage: home === "work" ? "reply" : "morning5" });
    }
    case "timing":
      if (move === "strike" || move === "twenty" || move === "forty") {
        const minutes = move === "strike" ? 0 : move === "twenty" ? 20 : 40;
        return minutes === takenAt(s.route) - bell ? take({ stage: "reply" }) : take({ doubt: "timing" });
      }
      break;
    case "reply": {
      const told = confessed(s);
      if (move === "own" && told) return take({ stage: "morning5", time: at(5, 8), told: "own" });
      if (!told && ((move === "identify" && did("watch")) || move === "object")) return take({ doubt: move });
      if (move === "report") return take({ stage: "morning5", time: at(5, 8), told: !second ? null : told ? "tell" : "open" });
      break;
    }
    case "ending": break;
  }
  return s;
}

/** What is kept between visits. A bookmark with no version belongs to the first edition. */
export function bookmarkDays({ edition, route, moves }: LanternDays) {
  return JSON.stringify(edition === 2 ? { version: 2, route, moves } : { route, moves });
}

export function resumeDays(raw: string | null): LanternDays | null {
  // Legacy saves can contain hundreds of redundant inspections. Bound parsing
  // separately from the compacted history and validate every original move.
  if (!raw || raw.length > 1_048_576) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || (data.version !== undefined && data.version !== 2) || !routes.includes(data.route) ||
      !Array.isArray(data.moves) || data.moves.length > 65536) return null;
    let s = beginDays(data.route, data.version === 2 ? 2 : 1);
    for (const m of data.moves) {
      if (typeof m !== "string") return null;
      const next = stepDays(s, m as Move);
      if (next === s) return null;
      s = next;
    }
    return s;
  } catch { return null; }
}

export function nextRoute(last?: Route): Route {
  return routes[last ? (routes.indexOf(last) + 1) % routes.length : crypto.getRandomValues(new Uint8Array(1))[0]! % routes.length]!;
}
