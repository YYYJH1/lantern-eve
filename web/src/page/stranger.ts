import { at, dayOf } from "./lantern-days.ts";

export const identities = ["swindler", "master", "fugitive"] as const;
type Identity = typeof identities[number];
export const parts = ["paper", "rib", "knot"] as const;
export type Part = typeof parts[number];
export const calls = ["craft", "zhou", "boat", "guest"] as const;
export type Call = typeof calls[number];
/** What the manager can ask over supper. */
export const suppers = ["home", "name", "lantern"] as const;
export type Supper = typeof suppers[number];
/** The questions at the inn in the first two editions. */
export const questions = ["passage", "price", "debt"] as const;
type Question = typeof questions[number];
/** The questions at the inn in the third edition. */
export const queries = ["made", "origin", "handover"] as const;
export type Query = typeof queries[number];
type Decision = "refund" | "hire" | "wait" | "terms";
/** A new case is of edition 3. A bookmark of an earlier edition is played to its end by the rules of its own. */
export type Edition = 1 | 2 | 3;

/** What two notes that do not hold together take of the afternoon, in minutes. */
export const MISSED = 15;

export const pedlar = { swindler: "mass", master: "mark", fugitive: "seen" } as const;
const interview = { swindler: "passage", master: "price", fugitive: "debt" } as const;
const findings = {
  swindler: { craft: "paste", zhou: "nod", boat: "ticket", guest: "silence" },
  master: { craft: "craft", zhou: "walkout", boat: "empty", guest: "silence" },
  fugitive: { craft: "craft", zhou: "nod", boat: "empty", guest: "slip" },
} as const;
const answers = {
  swindler: { home: "silence", name: "vague", lantern: "hurry" },
  master: { home: "years", name: "proper", lantern: "sulk" },
  fugitive: { home: "slip", name: "early", lantern: "indoors" },
} as const;
export type Note = "claim" | "sent" | "deposit" | "bind" | Part | typeof pedlar[Identity] | typeof findings[Identity][Call] |
  typeof answers[Identity][Supper];
/** These six sets open questions. Only the visitor can explain the circumstances. */
export const grounds: Record<Identity, readonly Note[][]> = {
  swindler: [["mass"], ["ticket"]],
  master: [["mark"], ["craft", "walkout"]],
  fugitive: [["seen"], ["craft", "slip"]],
};

/** What each note speaks of, for the words that turn it away from a question it says nothing about. */
export const topics = {
  claim: "own", sent: "own", paper: "look", rib: "look", knot: "look", mass: "market", mark: "mark", craft: "work", bind: "work",
  walkout: "pay", nod: "pay", sulk: "pay", ticket: "boat", empty: "boat", deposit: "date", hurry: "date", indoors: "date",
  seen: "guest", slip: "guest", early: "guest", years: "guest", proper: "guest", vague: "guest", paste: "paste", silence: "silence",
} as const satisfies Record<Note, string>;
const bearing: Record<Query, readonly Note[]> = {
  made: ["paper", "rib", "knot", "mass", "mark", "seen", "craft", "bind"],
  origin: ["mass", "mark", "seen", "craft", "bind", "walkout", "slip", "vague", "years", "proper", "sulk", "early", "indoors"],
  handover: ["deposit", "ticket", "nod", "walkout", "empty", "mass", "hurry", "sulk", "indoors"],
};
/** Whether the note says something about the question, whoever the visitor is. */
export const bears = (query: Query, note: Note): boolean => bearing[query].includes(note);

/** The pairs of notes that get the truth out of each visitor, on any question that both of them speak of. */
const proofs: Record<Identity, readonly (readonly [Note, Note])[]> = {
  swindler: [["mass", "knot"], ["mass", "vague"], ["ticket", "deposit"], ["ticket", "nod"], ["ticket", "mass"], ["ticket", "hurry"]],
  master: [["mark", "paper"], ["mark", "craft"], ["mark", "walkout"], ["craft", "walkout"], ["walkout", "deposit"], ["walkout", "empty"],
    ...(["years", "proper", "sulk"] as const).flatMap(said => (["mark", "craft", "walkout"] as const).map(note => [said, note] as const))],
  fugitive: [["bind", "rib"], ["bind", "seen"], ["bind", "slip"], ["seen", "slip"], ["early", "seen"], ["early", "bind"],
    ["indoors", "seen"], ["indoors", "bind"]],
};
export function holds(route: Identity, query: Query, cited: readonly Note[]): boolean {
  return cited.length === 2 && cited.every(n => bears(query, n)) && proofs[route].some(pair => pair.every(n => cited.includes(n)));
}

export type Short = "look" | "mass" | "mark" | "craft" | "bind" | "seen" | "pay" | "nosign";
/** What two notes that do not hold together still lack. */
export function missing(query: Query, cited: readonly Note[]): Short {
  const has = (...notes: Note[]) => notes.some(n => cited.includes(n));
  const looked = cited.filter(n => parts.some(part => part === n)).length;
  if (query === "made") {
    if (looked === 2) return "look";
    if (has("mass") && has("paper", "rib")) return "mass";
    if (has("mark") && has("rib", "knot")) return "mark";
    if (has("craft") && looked === 1) return "craft";
    if (has("bind") && has("paper", "knot")) return "bind";
    if (has("seen") && looked === 1) return "seen";
  }
  if (query === "handover" && has("sulk") && has("deposit", "empty")) return "pay";
  return "nosign";
}

/** The order in which the manager puts two notes into one breath. */
const telling = ["mass", "mark", "seen", "craft", "bind", "deposit", "nod", "empty", "vague", "hurry", "years", "proper", "sulk",
  "slip", "early", "indoors", "walkout", "ticket", "paper", "rib", "knot"] as const;
export const told = (cited: readonly Note[]) => telling.filter(n => cited.includes(n));

type Stage = "lamp" | "receipt" | "tea" | "compare" | "visits" | "supper" | "report" | "notes" | "question" | "reply" | "ending";
type Doubt = Part | "claim" | "deposit" | "mix" | "rumour" | "echo" | "more" | "source" | "limit" | "check" | Question;
export type Move = Part | Call | Supper | Question | Query | Decision | "deposit" | "rumour" | "paid" | "pedlar" | "added" | "echo" |
  "miss" | "survey" | "next" | "ask" | "back" | "revise" | "rewind" | `cite-${Note}`;
export interface CaseFile {
  edition: Edition;
  route: Identity;
  stage: Stage;
  time: number;
  notes: Note[];
  cited: Note[];
  /** The question chosen for the inn, in edition 3. */
  query: Query | null;
  selected: Part | null;
  doubt: Doubt | null;
  decision: Decision | null;
  moves: Move[];
}

export function beginCase(route: Identity, edition: Edition = 3): CaseFile {
  return { edition, route, stage: "lamp", time: at(1, 10), selected: null, notes: ["claim"], cited: [], query: null,
    moves: [], doubt: null, decision: null };
}

export function drawCase(last?: Identity): Identity {
  const n = last ? identities.indexOf(last) + 1 : crypto.getRandomValues(new Uint8Array(1))[0]!;
  return identities[n % identities.length]!;
}

/** How long each call takes, in minutes. */
const lasting: Record<Call, number> = { craft: 40, zhou: 30, boat: 30, guest: 45 };

/** One appointment on each workday. On the last afternoon the manager can make several short calls. */
export function appointments(s: CaseFile) {
  if (s.stage !== "visits" && s.stage !== "notes") return [];
  const day = dayOf(s.time);
  return calls.filter(id => !s.moves.includes(id)).map(id => {
    const start = Math.max(s.time, at(day, id === "guest" ? 18 : 8));
    const end = start + lasting[id];
    const closes = { craft: at(day, 17), zhou: at(day, 18), boat: Math.min(at(day, 17), at(6, 13, 20)),
      guest: Math.min(at(day, 22), at(6, 18, 20)) };
    return { id, start, end, late: end > closes[id] };
  });
}

// A single lead opens a question. A second record must bear on that question.
export function corroborated({ route, cited }: CaseFile): boolean {
  const has = (n: Note) => cited.includes(n);
  if (route === "swindler") return has("ticket") && (has("deposit") || has("mass"));
  const related: Note[] = route === "master" ? ["walkout", "craft", "mark"] : ["slip", "craft", "seen"];
  return related.filter(has).length >= 2;
}

/** Whether the visitor can be offered terms. In edition 3 one who has told the truth always can. */
export function canNegotiate(s: CaseFile): boolean {
  return s.edition === 3 || (corroborated(s) && (s.moves.includes("survey") ||
    (s.cited.includes(pedlar[s.route]) && !s.cited.includes("craft"))));
}

/** What the notebook cannot yet give the question chosen: not one note that speaks of it, or only one. */
export function lacking({ query, notes }: CaseFile): "none" | "one" | null {
  if (!query) return null;
  const found = notes.filter(n => bears(query, n)).length;
  return found > 1 ? null : found ? "one" : "none";
}

/** What day six says about a move: why a note is not taken, or what two notes that do not hold together lack. */
export type Say = { aside: Note } | { short: Short; quarter: boolean };
export function remark(before: CaseFile, move: Move, after: CaseFile): Say | null {
  const { edition, stage, query, cited, notes } = before;
  if (edition !== 3 || stage !== "notes" || !query) return null;
  if (move === "ask") {
    return cited.length === 2 && after.stage === "notes" ? { short: missing(query, cited), quarter: after.time > before.time } : null;
  }
  const note = notes.find(n => move === `cite-${n}`);
  return note && !bears(query, note) ? { aside: note } : null;
}

function objection({ route, cited }: CaseFile): Doubt | null {
  const sets = grounds[route];
  // A mark can be matched to the paper, and the crossing to the hour on the receipt.
  const relates = (note: Note) => sets.some(set => set.includes(note))
    || (note === "paper" && cited.includes("mark"))
    || (note === "deposit" && cited.includes("ticket"));
  if (cited.every(relates) && sets.some(set => set.every(n => cited.includes(n)))) return null;
  if (cited.length === 2 && cited.some(relates)) return "mix";
  const [n] = cited;
  if (n === "paper" || n === "knot" || n === "rib" || n === "claim" || n === "deposit") return n;
  return n && relates(n) ? "more" : "source";
}

export function advance(s: CaseFile, move: Move): CaseFile {
  const next = step(s, move, false);
  // Two notes that do not hold together cost the time it takes to think them over.
  return next === s && move === "ask" && s.edition === 3 && s.query && s.cited.length === 2 ? step(s, "miss", false) : next;
}

function step(s: CaseFile, move: Move, oldReply: boolean): CaseFile {
  const { edition, route, stage, notes, moves, cited, query } = s;
  const day = dayOf(s.time);
  const take = (patch: Partial<CaseFile>): CaseFile => ({ ...s, moves: [...moves, move], ...patch });
  const go = (stage: Stage, time: number) => take({ stage, time });
  // Failed guesses and retracted citations leave no trace in the saved account.
  if (s.doubt) {
    if (move !== "back") return s;
    if (s.doubt === "check") return { ...s, stage: "notes", moves: moves.slice(0, -2), doubt: null };
    return { ...s, moves: moves.slice(0, -1), doubt: null };
  }
  switch (stage) {
    case "lamp":
      if (move === "paper" || move === "rib" || move === "knot") {
        if (s.selected === move) break;
        return take({ selected: move, notes: [...notes.filter(n => n !== move), move],
          moves: [...moves.filter(m => m !== move), move] });
      }
      if (move === "deposit" && s.selected) {
        // The same morning Zhou tells what the visitor answered about the master.
        const heard = edition === 3 ? ["sent" as const] : [];
        return take({ stage: "receipt", time: at(2, 10, 30), notes: [...notes, "deposit", ...heard] });
      }
      break;
    case "receipt":
      if (move === "rumour") return take({ doubt: move });
      if (move === "paid") return go("tea", at(3, 14));
      break;
    case "tea":
      if (move === "pedlar") return go("compare", at(3, 14, 30));
      if (move === "survey" || (move === "miss" && edition !== 3)) return go("visits", at(4, 8));
      break;
    case "compare":
      if (move === "echo") return take({ doubt: move });
      if (move === "added") return take({ stage: "visits", time: at(4, 8), notes: [...notes, pedlar[route]] });
      break;
    case "visits":
    case "notes": {
      const call = appointments(s).find(a => a.id === move && !a.late);
      if (call) {
        // Over supper it is the question put to the visitor that decides what is noted.
        if (edition === 3 && call.id === "guest") return go("supper", call.start);
        const found = edition === 3 && call.id === "craft" && route === "fugitive" ? "bind" : findings[route][call.id];
        return take({ stage: "report", time: call.end, notes: [...notes, found] });
      }
      if (stage !== "notes") break;
      if (move === "wait") return take({ stage: "ending", time: at(7, 18), decision: "wait" });
      if (edition === 3) {
        // The question and the two notes are a choice of the moment. They are written down once they get the truth out.
        const asked = queries.find(q => q === move);
        if (asked) return asked === query ? s : { ...s, query: asked, cited: cited.filter(n => bears(asked, n)) };
        const tapped = notes.find(n => move === `cite-${n}`);
        if (tapped && query) {
          if (cited.includes(tapped)) return { ...s, cited: cited.filter(n => n !== tapped) };
          if (bears(query, tapped)) return { ...s, cited: [...cited, tapped].slice(-2) };
        }
        if (move === "ask" && query && holds(route, query, cited)) {
          return take({ stage: "reply", time: at(6, 18), moves: [...moves, query, ...cited.map(n => `cite-${n}` as const), "ask"] });
        }
        // The clock does not go past six for this, and at six a try costs nothing.
        const time = Math.min(s.time + MISSED, at(6, 18));
        if (move === "miss" && time > s.time) return take({ time });
        break;
      }
      const note = notes.find(n => move === `cite-${n}`);
      if (note) {
        if (cited.includes(note)) return { ...s, cited: cited.filter(n => n !== note), moves: moves.filter(m => m !== move) };
        if (cited.length === 2) return take({ doubt: "limit" });
        return take({ cited: [...cited, note] });
      }
      if (move === "ask") {
        if (!cited.length) return s;
        const doubt = objection(s);
        return doubt ? take({ doubt }) : take({ stage: "question" });
      }
      break;
    }
    case "supper": {
      const put = suppers.find(q => q === move);
      if (put) return take({ stage: "report", time: s.time + lasting.guest, notes: [...notes, answers[route][put]] });
      break;
    }
    case "report":
      if (move === "next") return day === 6 ? go("notes", s.time) : day === 5 ? go("notes", moves.includes("survey") ? at(6, 11, 45) : at(6, 12, 15)) : go("visits", at(5, 8));
      break;
    case "question":
      if (move === "revise") return { ...s, stage: "notes", moves: moves.slice(0, -1) };
      if (move === "passage" || move === "price" || move === "debt") {
        if (move !== interview[route]) return take({ doubt: move });
        if (!oldReply && !corroborated(s)) return take({ doubt: "check" });
        // A reply heard on a single lead makes the case one of edition 1.
        return take({ stage: "reply", time: at(6, 18), edition: corroborated(s) ? edition : 1 });
      }
      break;
    case "reply":
      if (move === "refund" || move === "hire" || (move === "terms" && canNegotiate(s))) return take({ stage: "ending", time: at(7, 18), decision: move });
      break;
    case "ending": break;
  }
  // Return to the same afternoon and the same visitor, before deciding whether to consult the peddler.
  if (move === "rewind" && (stage === "notes" || stage === "ending")) {
    return moves.slice(0, moves.indexOf("paid") + 1).reduce(advance, beginCase(route, edition === 3 ? 3 : 2));
  }
  return s;
}

export function caseBookmark({ edition, route, moves, query, cited }: CaseFile): string {
  if (edition === 3) return JSON.stringify({ version: 3, route, moves, pick: { question: query, cited } });
  return JSON.stringify({ version: edition, route, moves });
}

/** The case with the question and the notes that its bookmark says were chosen, as far as they fit the notebook. */
function picked(s: CaseFile, pick: unknown): CaseFile {
  // Only the sixth day has a question to choose.
  if (s.stage !== "notes" && !(s.stage === "report" && dayOf(s.time) === 6)) return s;
  const { question, cited } = Object(pick) as { question?: unknown; cited?: unknown };
  const query = queries.find(q => q === question);
  if (!query) return s;
  const fits = (n: unknown): n is Note => s.notes.includes(n as Note) && bears(query, n as Note);
  return { ...s, query, cited: Array.isArray(cited) ? [...new Set<unknown>(cited)].filter(fits).slice(-2) : [] };
}

export function resumeCase(raw: string | null): CaseFile | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || !identities.includes(data.route) || !Array.isArray(data.moves) || data.moves.length > 100) return null;
    if (![undefined, 1, 2, 3].includes(data.version)) return null;
    // Older players could already have heard the explanation and settled on one lead.
    const oldReply = (data.version ?? 1) === 1 && !data.moves.includes("survey") && !data.moves.includes("terms");
    let s = beginCase(data.route, data.version === 3 ? 3 : 2);
    for (const m of data.moves) {
      if (typeof m !== "string") return null;
      const next = step(s, m as Move, oldReply);
      if (next === s) return null;
      s = next;
    }
    if (s.edition !== 3) return s;
    // The moves of edition 3 are all moves that stay: a choice that was never put to the visitor is not among them.
    return s.moves.join() === data.moves.join() ? picked(s, data.pick) : null;
  } catch { return null; }
}
