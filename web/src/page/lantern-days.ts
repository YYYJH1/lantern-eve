export const OBJECTS = ["cloth", "horse", "tassel"] as const;
export type ObjectId = typeof OBJECTS[number];
export const isObject = (id: unknown): id is ObjectId => OBJECTS.some(key => id === key);

/** The five days have their own clock. A bookmark contains only the opening draw and the player's moves. */
export const routes = ["apprentice", "child", "clerk", "maker"] as const;
export type Route = typeof routes[number];
export const places = ["room", "bank", "store", "loft"] as const;
type Place = typeof places[number];
const hiding: Record<Route, Place> = { apprentice: "room", child: "bank", clerk: "store", maker: "loft" };
type Visit = "granny" | "carpenter";
type Alibi = "afu" | "shitou" | "both";
type Err = "timing" | "pair" | "alibi" | "identify" | "object";
export type Move = ObjectId | Visit | Alibi | Place | "bamboo" | "wood" | "reserve" | "arrange" | "register" | "delivery" | "light" | "examine"
  | "closing" | "lock" | "gong" | "dawn" | "inspect" | "ask" | "quote-lamp" | `quote-${ObjectId}` | "visit" | "back"
  | "clear" | "defer" | "promise" | "decline" | "stock" | "order" | "hands" | "tea" | "watch" | "answer"
  | "recall" | "twenty" | "forty" | "strike" | "identify" | "object" | "report" | "finish" | "honour" | "parade" | "preview" | "previewDawn" | "previewSearch";
export const at = (day: number, hour: number, minute = 0) => (day - 1) * 1440 + hour * 60 + minute;
export const dayOf = (time: number) => Math.floor(time / 1440) + 1;
export function hourOf(time: number) {
  const digits = (n: number) => String(n).padStart(2, "0");
  return digits(Math.floor(time / 60) % 24) + ":" + digits(time % 60);
}

export const bell = at(2, 23);
export const takenAt = (route: Route) => at(2, 23, route === "maker" ? 20 : 40);
const stages = ["materials", "delivered", "lighting", "closing", "locked", "bell", "empty", "morning", "visits",
  "challenge", "offer", "work", "timing", "reply", "morning5", "ending"] as const;
export type Stage = typeof stages[number];
export interface LanternDays {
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
}

export function beginDays(route: Route): LanternDays {
  return { stage: "materials", route, time: at(1, 8), moves: [], seen: [], asked: [], selected: null, doubt: null,
    paired: false, found: null, notice: null };
}
export const gone = (s: LanternDays) => s.time >= takenAt(s.route);
export const visited = (s: LanternDays) => s.moves.includes("carpenter") && s.moves.includes("granny");
export const atBell = (s: LanternDays): Alibi | null => !visited(s) ? null :
  s.route === "apprentice" ? "shitou" : s.route === "child" ? "afu" : "both";
export const outcome = (s: LanternDays) => s.found ? s.moves.includes("finish") ? "both" : "original" :
  s.moves.includes("finish") ? "spare" : "neither";
export const paid = (s: LanternDays) => !s.moves.includes("promise") ? "free" : s.moves.includes("honour") ? "kept" : "broken";

type Work = "stock" | "order" | "hands" | "tea" | "watch" | Place | "finish" | "honour";
export type Activity = { id: Work; start: number; end: number; close: number; late: boolean };

/** Searching and helping use the same hours. Each closing hour is the latest return, not the latest departure. */
export function activities(s: LanternDays): Activity[] {
  const work: Activity[] = [];
  const did = (m: Move) => s.moves.includes(m);
  function add(id: Work, hours: number, close: number, opens = 0) {
    if (did(id)) return;
    const start = Math.max(opens, s.time);
    const end = start + hours * 60;
    work.push({ id, start, end, close, late: end > close });
  }
  if (s.stage === "work") {
    if (!did("stock")) add("stock", did("reserve") ? 1 : 3, at(4, 13));
    else if (!did("order")) add("order", 2, at(4, 15));
    else add("hands", 3, at(4, 18));
    add("tea", did("arrange") ? 0 : 1, at(4, 18), did("arrange") ? 0 : at(4, 10));
    add("watch", 1, at(4, 18), at(4, 15));
    if (did("watch") && !s.found) for (const p of places) add(p, 1.5, at(4, 19));
  }
  if (s.stage === "morning5") {
    if (did("order")) add("finish", did("hands") ? 1 : 4, at(5, 12));
    if (did("promise")) add("honour", did("register") ? 0 : 1, at(5, 12));
  }
  return work;
}

export function stepDays(s: LanternDays, move: Move): LanternDays {
  const did = (m: Move) => s.moves.includes(m);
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
      if (move === "preview" && !s.moves.length) return go("lighting", at(2, 17, 30));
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
    case "locked": if (move === "gong") return go("bell", bell); break;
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
      if ((move === "granny" || move === "carpenter") && !did(move)) return take({ time: s.time + 90 });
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
      if (move === "recall" && s.stage === "work" && s.found) return go("timing", at(4, 19));
      if (move === "answer" && s.stage === "work") return go("reply", at(4, 19));
      if (move === "parade" && s.stage === "morning5") return go("ending", at(5, 18));
      const job = activities(s).find(a => a.id === move && !a.late);
      if (job) return take({ time: job.end, found: job.id === hiding[s.route] ? job.id : s.found });
      break;
    }
    case "timing":
      if (move === "strike" || move === "twenty" || move === "forty") {
        const minutes = move === "strike" ? 0 : move === "twenty" ? 20 : 40;
        return minutes === takenAt(s.route) - bell ? take({ stage: "reply" }) : take({ doubt: "timing" });
      }
      break;
    case "reply":
      if ((move === "identify" && did("watch")) || move === "object") return take({ doubt: move });
      if (move === "report") return go("morning5", at(5, 8));
      break;
    case "ending": break;
  }
  return s;
}

export function resumeDays(raw: string | null): LanternDays | null {
  // Legacy saves can contain hundreds of redundant inspections. Bound parsing
  // separately from the compacted history and validate every original move.
  if (!raw || raw.length > 1_048_576) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || !routes.includes(data.route) || !Array.isArray(data.moves) || data.moves.length > 65536) return null;
    let s = beginDays(data.route);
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
