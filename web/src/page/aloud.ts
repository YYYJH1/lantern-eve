/**
 * What people say aloud over the map: the three lines of the scene where the clan book is put right (the event `book_mended`, where the manager
 * was there), and the two that are said over the meal of the two families (the lines of the event `feast`). The lines are the core's. The page
 * plays them as a show of the map (`director.ts`): the camera goes to where they are said, each line stands for as long as it takes to read, the
 * scene of the book has its title first, and the player can end it.
 */
import type { Lang } from "../i18n/index.ts";
import type { CoreEvent } from "../shared/protocol.ts";
import type { Show, Stop, StopAt } from "./director.ts";
import { type Name, readName } from "./scene.ts";

/** Milliseconds the camera takes to get to where the lines are said. */
const TRAVEL_MS = 800;
/** Milliseconds the title of the scene of the book stands. */
const TITLE_MS = 2200;
/** How close the camera looks at the people who speak. */
const ZOOM = 2.2;
/** A line is read in this long at the least, and each character adds to it: a Chinese character takes longer to read than a letter. */
const LEAST_MS = 2500;
const START_MS = 1200;
const PER_CHAR_MS: Readonly<Record<Lang, number>> = { zh: 220, en: 65 };

/** How long a line of this text stands, in milliseconds. */
export const readingMs = (text: string, lang: Lang): number => Math.max(LEAST_MS, START_MS + [...text].length * PER_CHAR_MS[lang]);

/** What the show is made with: the names of people, whether the town has a place, and the language of the page. */
export interface AloudContext {
  nameOf(id: string): Name;
  hasPlace(id: string): boolean;
  lang: Lang;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The lines of an event, each with who says it, without the ones that are short of either. */
function linesOf(value: unknown): Array<{ npc: string; text: Name }> {
  return (Array.isArray(value) ? value : []).flatMap((raw) => {
    if (!isRecord(raw) || typeof raw.npc !== "string") return [];
    const text = readName(raw);
    return text.zh === "" && text.en === "" ? [] : [{ npc: raw.npc, text }];
  });
}

/**
 * The show of what an event has said aloud, or null where it has none: the scene of the book where the manager was not there, a meal of a core
 * that sends no lines, or any other event.
 */
export function aloudShow(event: CoreEvent, ctx: AloudContext): Show | null {
  const book = event.kind === "book_mended" && event.seen === true;
  if (!book && event.kind !== "feast") return null;
  const lines = linesOf(event.lines);
  if (lines.length === 0) return null;
  const at: StopAt = typeof event.venue === "string" && ctx.hasPlace(event.venue) ? { place: event.venue } : "town";
  const stops: Stop[] = lines.map((line) => ({
    at,
    zoom: ZOOM,
    travel: 0,
    hold: readingMs(ctx.lang === "zh" ? line.text.zh : line.text.en, ctx.lang),
    caption: { key: "dialogue.says", names: { name: ctx.nameOf(line.npc), text: line.text } },
  }));
  if (book) stops.unshift({ at, zoom: ZOOM, travel: 0, hold: TITLE_MS, caption: { key: "quarrel.scene.title", style: "title" } });
  // The way there is the first stop's.
  stops[0] = { ...stops[0]!, travel: TRAVEL_MS };
  return { id: String(event.kind), skippable: true, spoken: true, stops };
}
