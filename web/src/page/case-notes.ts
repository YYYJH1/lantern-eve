/** Private working notes. Never infer a finding from the story, a missing clue or a mark on a rumour. */
import { isDetail, type Detail, type Observation } from "./notebook.ts";

const questions = {
  scratches: "boat", repair: "boat", impact: "boat", pole: "boat",
  water: "river", timber: "river", overflow: "river",
  print: "steps", wine: "steps", crossing: "steps", lamp: "lamp",
} as const;

export const questionFor = (detail: Detail) => questions[detail];

const witnesses = {
  pole: "gengfu", overflow: "gengfu", crossing: "gengfu",
  impact: "xiao_man", lamp: "miaozhu",
} as const;

/** A footprint and a witness account can share a notebook entry. Only the latter has a conversation. */
export function interview(note: Observation) {
  const { kind, source } = note;
  if (source.kind !== "heard" || source.how !== "saw" || !(kind in witnesses)) return null;
  const part = kind as keyof typeof witnesses;
  return source.whoId === witnesses[part] ? { part, who: source.who } : null;
}

export const READINGS = ["certain", "open", "limited"] as const;
export type Reading = (typeof READINGS)[number];
export interface PencilNote {
  first: Reading;
  other: Detail | null;
  answer: Reading | null;
}
export type CaseNotes = Partial<Record<Detail, PencilNote>>;
const isReading = (value: unknown): value is Reading => READINGS.some((r) => r === value);

/** Page saves keep choices, never a copy of evidence. An absent or stale reference cannot restore a witness. */
export function readCaseNotes(value: unknown, known: readonly Observation[]): CaseNotes {
  const out: CaseNotes = {};
  if (typeof value !== "object" || value === null) return out;
  const have = new Set(known.map((o) => o.kind));
  for (const [key, choice] of Object.entries(value)) {
    if (!isDetail(key) || !have.has(key) || typeof choice !== "object" || choice === null) continue;
    const { first, other, answer } = choice as Record<string, unknown>;
    if (!isReading(first)) continue;
    const valid = isDetail(other) && other !== key && have.has(other);
    out[key] = { first, other: valid ? other : null, answer: (other === null || valid) && isReading(answer) ? answer : null };
  }
  return out;
}

/** What these particular lines establish, even when the player has learned more elsewhere. */
export function weigh(anchor: Detail, other: Detail | null) {
  const has = (detail: Detail) => anchor === detail || other === detail;
  switch (questionFor(anchor)) {
    case "boat":
      if (has("impact")) return { holds: "limited", why: "impact" } as const;
      if (has("repair")) return { holds: "open", why: "repair" } as const;
      if (has("pole")) return { holds: "open", why: "pole" } as const;
      if (has("water") || has("timber") || has("overflow")) return { holds: "open", why: "river" } as const;
      return { holds: "open", why: "scratches" } as const;
    case "river":
      if (has("overflow")) return { holds: "limited", why: "overflow" } as const;
      return { holds: "open", why: has("water") ? "water" : "timber" } as const;
    case "steps":
      if (has("crossing")) return { holds: "limited", why: has("print") ? "shoe" : "crossing" } as const;
      return { holds: "open", why: has("wine") ? "wine" : "print" } as const;
    case "lamp":
      return { holds: "limited", why: "lamp" } as const;
  }
}
