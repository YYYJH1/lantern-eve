import { at, dayOf } from "./lantern-days.ts";

export const identities = ["swindler", "master", "fugitive"] as const;
type Identity = typeof identities[number];
export const parts = ["paper", "rib", "knot"] as const;
export type Part = typeof parts[number];
export const calls = ["craft", "zhou", "boat", "guest"] as const;
export type Call = typeof calls[number];
export const questions = ["passage", "price", "debt"] as const;
type Question = typeof questions[number];
type Decision = "refund" | "hire" | "wait" | "terms";

export const pedlar = { swindler: "mass", master: "mark", fugitive: "seen" } as const;
const interview = { swindler: "passage", master: "price", fugitive: "debt" } as const;
const findings = {
  swindler: { craft: "paste", zhou: "nod", boat: "ticket", guest: "silence" },
  master: { craft: "craft", zhou: "walkout", boat: "empty", guest: "silence" },
  fugitive: { craft: "craft", zhou: "nod", boat: "empty", guest: "slip" },
} as const;
export type Note = "claim" | "deposit" | Part | typeof pedlar[Identity] | typeof findings[Identity][Call];
/** These six sets open questions. Only the visitor can explain the circumstances. */
export const grounds: Record<Identity, readonly Note[][]> = {
  swindler: [["mass"], ["ticket"]],
  master: [["mark"], ["craft", "walkout"]],
  fugitive: [["seen"], ["craft", "slip"]],
};
type Stage = "lamp" | "receipt" | "tea" | "compare" | "visits" | "report" | "notes" | "question" | "reply" | "ending";
type Doubt = Part | "claim" | "deposit" | "mix" | "rumour" | "echo" | "more" | "source" | "limit" | "check" | Question;
export type Move = Part | Call | Question | Decision | "deposit" | "rumour" | "paid" | "pedlar" | "added" | "echo" |
  "miss" | "survey" | "next" | "ask" | "back" | "revise" | "rewind" | `cite-${Note}`;
export interface CaseFile {
  route: Identity;
  stage: Stage;
  time: number;
  notes: Note[];
  cited: Note[];
  selected: Part | null;
  doubt: Doubt | null;
  decision: Decision | null;
  moves: Move[];
}

export function beginCase(route: Identity): CaseFile {
  return { route, stage: "lamp", time: at(1, 10), selected: null, notes: ["claim"], cited: [],
    moves: [], doubt: null, decision: null };
}

export function drawCase(last?: Identity): Identity {
  const n = last ? identities.indexOf(last) + 1 : crypto.getRandomValues(new Uint8Array(1))[0]!;
  return identities[n % identities.length]!;
}

/** One appointment on each workday. On the last afternoon the manager can make several short calls. */
export function appointments(s: CaseFile) {
  if (s.stage !== "visits" && s.stage !== "notes") return [];
  const day = dayOf(s.time);
  return calls.filter(id => !s.moves.includes(id)).map(id => {
    const start = Math.max(s.time, at(day, id === "guest" ? 18 : 8));
    const end = start + (id === "guest" ? 45 : id === "craft" ? 40 : 30);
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

export function canNegotiate(s: CaseFile): boolean {
  return corroborated(s) && (s.moves.includes("survey") ||
    (s.cited.includes(pedlar[s.route]) && !s.cited.includes("craft")));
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
  return step(s, move, false);
}

function step(s: CaseFile, move: Move, oldReply: boolean): CaseFile {
  const { route, stage, notes, moves, cited } = s;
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
      if (move === "deposit" && s.selected) return take({ stage: "receipt", time: at(2, 10, 30), notes: [...notes, "deposit"] });
      break;
    case "receipt":
      if (move === "rumour") return take({ doubt: move });
      if (move === "paid") return go("tea", at(3, 14));
      break;
    case "tea":
      if (move === "pedlar") return go("compare", at(3, 14, 30));
      if (move === "miss" || move === "survey") return go("visits", at(4, 8));
      break;
    case "compare":
      if (move === "echo") return take({ doubt: move });
      if (move === "added") return take({ stage: "visits", time: at(4, 8), notes: [...notes, pedlar[route]] });
      break;
    case "visits":
    case "notes": {
      const call = appointments(s).find(a => a.id === move && !a.late);
      if (call) return take({ stage: "report", time: call.end, notes: [...notes, findings[route][call.id]] });
      if (stage !== "notes") break;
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
      if (move === "wait") return take({ stage: "ending", time: at(7, 18), decision: "wait" });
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
        return go("reply", at(6, 18));
      }
      break;
    case "reply":
      if (move === "refund" || move === "hire" || (move === "terms" && canNegotiate(s))) return take({ stage: "ending", time: at(7, 18), decision: move });
      break;
    case "ending": break;
  }
  // Return to the same afternoon and the same visitor, before deciding whether to consult the peddler.
  if (move === "rewind" && (stage === "notes" || stage === "ending")) {
    return moves.slice(0, moves.indexOf("paid") + 1).reduce(advance, beginCase(route));
  }
  return s;
}

export function caseBookmark(s: CaseFile): string {
  const oldReply = (s.stage === "reply" || (s.stage === "ending" && s.decision !== "wait")) && !corroborated(s);
  return JSON.stringify({ version: oldReply ? 1 : 2, route: s.route, moves: s.moves });
}

export function resumeCase(raw: string | null): CaseFile | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || !identities.includes(data.route) || !Array.isArray(data.moves) || data.moves.length > 64) return null;
    if (data.version !== undefined && data.version !== 1 && data.version !== 2) return null;
    // Older players could already have heard the explanation and settled on one lead.
    const oldReply = (data.version ?? 1) === 1 && !data.moves.includes("survey") && !data.moves.includes("terms");
    let s = beginCase(data.route);
    for (const m of data.moves) {
      if (typeof m !== "string") return null;
      const next = step(s, m as Move, oldReply);
      if (next === s) return null;
      s = next;
    }
    return s;
  } catch { return null; }
}
