import { interview } from "./case-notes.ts";
import type { NotebookEntry } from "./notebook.ts";
import { readStatementLast, type StatementCard, type StatementLast, type StatementPart } from "./slice.ts";

/** The margin of the notebook records the speech as given. Editing tomorrow's card doesn't change it. */
export interface Speech {
  result: StatementLast;
  lines: { part: StatementPart; option: string; notes: string[] }[];
  proof: boolean | null;
}
export interface Citation {
  part: StatementPart;
  option: string;
  entry: string;
}

export function speechAt(card: StatementCard, proof: unknown): Speech | null {
  if (!card.last) return null;
  const lines = card.parts.flatMap(({ part, chosen, options }) => {
    const option = options.find(o => o.id === chosen);
    return option ? [{ part, option: option.id, notes: [...option.entries] }] : [];
  });
  return { result: card.last, lines, proof: typeof proof === "boolean" ? proof : null };
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Retain only choices still on the card. An old save can supply a result without the original draft. */
export function readSpeeches(raw: unknown, card: StatementCard | null): Speech[] {
  const last = card?.last;
  if (!card || !last) return [];
  const days = new Map<number, Speech>();
  if (Array.isArray(raw)) for (const item of raw.slice(-2)) {
    if (!record(item) || !Array.isArray(item.lines)) continue;
    const saved = readStatementLast(item.result);
    if (!saved || saved.day < 4 || saved.day > last.day || saved.accepted > saved.named) continue;
    const result = saved.day === last.day ? { ...last } : saved;
    if (saved.minute !== undefined && result.hour === saved.hour) result.minute = saved.minute;
    const lines: Speech["lines"] = [];
    for (const line of item.lines) {
      if (!record(line) || !Array.isArray(line.notes)) continue;
      const part = card.parts.find(p => p.part === line.part);
      const opt = part?.options.find(o => o.id === line.option);
      if (!part || !opt || lines.some(l => l.part === part.part)) continue;
      const ids = new Set(line.notes);
      lines.push({ part: part.part, option: opt.id, notes: opt.entries.filter(id => ids.has(id)) });
    }
    days.set(result.day, { result, lines, proof: typeof item.proof === "boolean" ? item.proof : null });
  }
  if (!days.has(last.day)) days.set(last.day, { result: last, lines: [], proof: null });
  return [...days.values()].sort((a, b) => a.result.day - b.result.day);
}

export function nextStep({ result: r, proof }: Speech) {
  if (r.told) return "settled";
  if (r.wrong.length) return "amend";
  if (proof === false) return "proof";
  if (r.named < 5) return "few";
  if (r.percent < 60) return "unconvinced";
  if (r.elder === "absent") return "absent";
  if (r.elder === "refused") return "refused";
  return "review";
}

/** Whom the reading of a cause lays the deed on. */
const DOER: Partial<Record<string, string>> = { boat: "old_he", drunk: "zhou_dalang" };

/** Never choose a witness from the hidden story. Even one note may contain several distinct sources. Once the one it names has owned up, that is the answer. */
export function questionForLine(line: Speech["lines"][number], entries: readonly NotebookEntry[]) {
  const held = entries.filter(e => line.notes.includes(e.id));
  const readings = held.flatMap(e => e.observations ?? []);
  const topic: "rumour" | "drunk" | "boat" | "flood" = line.part === "rumour" ? "rumour" :
    line.option.startsWith("drunk") ? "drunk" : line.option.startsWith("boat") ? "boat" :
    line.option.startsWith("flood") ? "flood" : "rumour";
  const admitted = held.find(e => e.caseRole === "admission" && e.source.kind === "heard" && e.source.whoId === DOER[topic]);
  if (admitted) return { topic, admitted, source: null, id: admitted.id };
  const wanted = { drunk: ["crossing"], boat: ["impact", "pole"], flood: ["overflow", "lamp"], rumour: [] }[topic] as string[];
  for (const kind of wanted) {
    for (const reading of readings) {
      if (reading.kind !== kind || reading.source.kind !== "heard") continue;
      const answer = interview(reading);
      if (answer) return { topic, admitted: null, source: { ...answer, whoId: reading.source.whoId }, id: reading.entry };
    }
  }
  const preferred = topic === "rumour" ? held.find(e => e.caseRole === "account") :
    held.find(e => e.observations?.length || e.source.kind === "seen");
  return { topic, admitted: null, id: (preferred ?? held[0])?.id, source: null };
}
