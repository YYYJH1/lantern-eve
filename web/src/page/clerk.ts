import type { CoreEvent } from "../shared/protocol.ts";
import type { FrameTime } from "./frame.ts";
import type { NotebookEntry } from "./notebook.ts";
import { CLERK, isOpeningAccount } from "./tutorial.ts";

export const SHOPKEEPER = "zhou_zhanggui";
export type Choice = "plead" | "work" | "decline" | "ask";
export type Decision = Exclude<Choice, "ask"> | "stay" | "refused";
export interface ClerkStory {
  /** A clarification witnessed by the player. Null heard means that word has yet to reach the shop. */
  publicDay: number;
  heard: number | null;
  way: "present" | "later" | null;
  believed: boolean;
  decision: Decision | null;
  decided: number | null;
}

const record = (r: unknown): r is Record<string, unknown> => typeof r === "object" && !!r && !Array.isArray(r);

/** Only the statement about the clerk's own words counts. Neither the hidden case nor a date alone starts the request. */
export function hearClerk(s: ClerkStory | null, event: CoreEvent, day: number, entries: readonly NotebookEntry[], repeated = false): ClerkStory | null {
  if (s?.heard != null) return s;
  const quoted = event.kind === "clarified" && event.prop === "pr_liner_damaged_jealous" && event.judgment === "unsupported";
  if ((quoted || (event.kind === "stated" && repeated)) && Array.isArray(event.audience)) {
    const basis = event.basis;
    if (!entries.some(e => isOpeningAccount(e) && (repeated || (Array.isArray(basis) && basis.includes(e.id))))) return s;
    const row = event.audience.find(r => record(r) && r.npc === SHOPKEEPER);
    return { publicDay: s?.publicDay ?? day, heard: row ? day : null, way: row ? "present" : null,
      believed: row?.after === "for", decision: null, decided: null };
  }
  if (s && event.kind === "told" && event.listener === SHOPKEEPER && event.speaker === "player" &&
      event.prop === "pr_set_straight" && (event.outcome === "took" || event.outcome === "knew")) {
    return { ...s, heard: day, way: "later", believed: true };
  }
  return s;
}

export function readClerk(raw: unknown, day: number, entries: readonly NotebookEntry[]): ClerkStory | null {
  const valid = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= day;
  if (!record(raw) || !entries.some(isOpeningAccount) || !valid(raw.publicDay, 1) || typeof raw.believed !== "boolean") return null;
  const { publicDay, heard, way, believed, decision, decided } = raw;
  if (heard === null && way === null && !believed && decision === null && decided === null)
    return { publicDay, heard, way, believed, decision, decided };
  if (!valid(heard, publicDay) || (way !== "present" && way !== "later")) return null;
  if (decision === null && decided === null) return { publicDay, heard, way, believed, decision, decided };
  if (!valid(decided, heard + 1)) return null;
  if (decision === "plead" || decision === "stay" || decision === "refused" || decision === "work" || decision === "decline")
    return { publicDay, heard, way, believed, decision, decided };
  return null;
}

type Clock = Pick<FrameTime, "day" | "hour">;
export function clerkScene(s: ClerkStory | null, person: string, clock: Clock) {
  if (!s || s.heard === null || s.heard >= clock.day) return null;
  const late = clock.day === 5 && clock.hour >= 12;
  if (person === SHOPKEEPER && s.decision === "plead" && !late) return "ask";
  if (person !== CLERK) return null;
  if (late && (s.decision === null || s.decision === "plead")) return "late";
  if (s.decision === null) return s.way;
  if (s.decision === "plead") return "plead";
  if (s.decided === clock.day) return s.decision === "work" ? "workToday" : s.decision === "decline" ? "declineToday" : s.decision;
  return s.decision;
}

export function answerClerk(s: ClerkStory, person: string, now: Clock, choice: Choice, friendly: boolean): ClerkStory {
  const scene = clerkScene(s, person, now);
  if (choice === "ask" && scene === "ask") return { ...s, decision: s.believed || friendly ? "stay" : "refused", decided: now.day };
  if (choice !== "ask" && (scene === "present" || scene === "later")) return { ...s, decision: choice, decided: now.day };
  return s;
}

export function clerkEnd(s: ClerkStory | null) {
  if (!s || s.heard === null || s.heard >= 5) return null;
  return s.decision === "plead" || s.decision === null ? "late" : s.decision;
}
