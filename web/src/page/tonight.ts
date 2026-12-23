/*
 * What is settled for the last night and what is not. From 6:00 of the last day until the ending the player's part of a frame has
 *
 *   tonight {way, together, slighted, light: {npc, asked}, lead: the same, speak: the same,
 *            front: {npcs, left, asked}, back: the same, slots: {npcs: [{npc, slot}], left, asked}}
 *
 * `way` is how the parade crosses ("bridge", "lane" or "none"), `slighted` the family that has been given nothing while the other has the main lantern
 * ("fam_li", "fam_zhou" or ""), and `asked` the people who have asked for a job that they do not have. A sheet of the page lays it out.
 */

/** One of the three jobs that one person does: who has it, and who has asked for it. */
export interface TonightRole {
  npc: string | null;
  asked: string[];
}

/** A row of stalls of the market: who has one, how many are left and who has asked for one. */
export interface TonightStalls {
  npcs: string[];
  left: number;
  asked: string[];
}

/** The programme of the stage: who is on it and in which place, how many places are left and who has asked for one. */
export interface TonightProgramme {
  npcs: Array<{ npc: string; slot: number }>;
  left: number;
  asked: string[];
}

export interface Tonight {
  way: "bridge" | "lane" | "none";
  together: boolean;
  slighted: "fam_li" | "fam_zhou" | "";
  light: TonightRole;
  lead: TonightRole;
  speak: TonightRole;
  front: TonightStalls;
  back: TonightStalls;
  slots: TonightProgramme;
}

const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const ids = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id !== "") : []);
const whole = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0);

function role(value: unknown): TonightRole {
  const row = record(value);
  return { npc: typeof row.npc === "string" && row.npc !== "" ? row.npc : null, asked: ids(row.asked) };
}

function stalls(value: unknown): TonightStalls {
  const row = record(value);
  return { npcs: ids(row.npcs), left: whole(row.left), asked: ids(row.asked) };
}

function programme(value: unknown): TonightProgramme {
  const row = record(value);
  const npcs = (Array.isArray(row.npcs) ? row.npcs : [])
    .map((entry) => record(entry))
    .filter((entry) => typeof entry.npc === "string" && entry.npc !== "" && whole(entry.slot) > 0)
    .map((entry) => ({ npc: entry.npc as string, slot: entry.slot as number }))
    .sort((a, b) => a.slot - b.slot);
  return { npcs, left: whole(row.left), asked: ids(row.asked) };
}

/** `player.tonight` of a frame, or null where there is none or it does not say how the parade goes. */
export function readTonight(value: unknown): Tonight | null {
  const raw = record(value);
  if (raw.way !== "bridge" && raw.way !== "lane" && raw.way !== "none") return null;
  return {
    way: raw.way,
    together: raw.together === true,
    slighted: raw.slighted === "fam_li" || raw.slighted === "fam_zhou" ? raw.slighted : "",
    light: role(raw.light),
    lead: role(raw.lead),
    speak: role(raw.speak),
    front: stalls(raw.front),
    back: stalls(raw.back),
    slots: programme(raw.slots),
  };
}
