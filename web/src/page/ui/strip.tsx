import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import type { ViewFrame } from "../frame.ts";
import type { Play, TalkRecord } from "../play.ts";
import type { Scene } from "../scene.ts";
import { fetchPortraits, PortraitArt, type Mood } from "./portrait-art.tsx";
import { Portrait } from "./portrait.tsx";

export interface TalkStripProps {
  lang: Lang;
  scene: Scene | null;
  frame: ViewFrame | null;
  play: Play;
  /** The tick of the latest frame. */
  tick: number;
  /** The person picked on the map, who is not the partner of a talk until the player talks to them. */
  selectedId: string | null;
  /** The card of somebody picked who is not the partner of the talk, which the dock lays beside the sheet where there is room and above it where there is not. */
  person: ComponentChildren;
  /** Whether the page has the sprites to cut a portrait from. */
  sprites: boolean;
  /** The talk (`TalkArea`): the head of the sheet, what has been said and the lists, and the acts at its foot. */
  children?: ComponentChildren;
}

function nameOf(scene: Scene | null, id: string, lang: Lang): string {
  const person = scene?.cast.find((p) => p.id === id);
  return person === undefined ? id : pick(person.name, lang);
}

/** The height the sheet may take with a list or a request on it, whatever lies over it, in pixels. */
const SHEET_LEAST = 390;
/** Under this much room a request on the sheet is set closer, in pixels. */
const LOW_ROOM = 520;

/**
 * The line of the page. In a talk it is the sheet's: what the person just said, or that they are listening. Out of one it is what somebody
 * just said, the person picked first, and nothing when nobody is speaking: the next step is on the slip, and who is picked is on the note of
 * the person.
 */
export function currentLine(props: Pick<TalkStripProps, "lang" | "scene" | "frame" | "play" | "tick" | "selectedId">, partner: string | null): string | null {
  const { scene, frame, tick, selectedId, lang } = props;
  // What the page has somebody say over the map (a verse, a rumour) is a line of the town for a reader who cannot see it, outside a talk.
  const live = [...(frame?.bubbles ?? []), ...(partner === null ? props.play.eggs.lines : [])].filter((b) => tick < b.until);
  if (partner !== null) {
    const name = nameOf(scene, partner, lang);
    const mine = [...live].reverse().find((b) => b.npc === partner);
    return mine === undefined ? t("talk.prompt", { name }) : t("dialogue.says", { name, text: pick(mine.text, lang) });
  }
  const mine = selectedId === null ? undefined : [...live].reverse().find((b) => b.npc === selectedId);
  const said = mine ?? live[live.length - 1];
  return said === undefined ? null : t("dialogue.says", { name: nameOf(scene, said.npc, lang), text: pick(said.text, lang) });
}

/** How the person looks: stern after an answer that turned the player down or cost hearts, plain again after the next friendly one. */
function moodOf(record: TalkRecord): Mood {
  let mood: Mood = "plain";
  let sour = false; // the act in hand has turned the player down, or cost them
  for (const line of record.lines) {
    if (line.who === "you") sour = false;
    sour ||= line.came?.result?.ok === false || line.came?.hearts?.some((heart) => heart.delta < 0) === true;
    if (sour) mood = "stern";
    else if (line.who === "them" && line.parting !== true) mood = "plain";
  }
  return mood;
}

/**
 * The talk as one sheet of paper at the bottom of the map: the portrait of the person talked to at its left, and the head, the body and the
 * foot of the talk (`TalkArea`). It is there while the player talks, and after a person has had to go until it is put away. The card of
 * somebody else picked on the map lies beside it.
 */
export function TalkStrip(props: TalkStripProps) {
  const { lang, scene, play, person, sprites, children } = props;
  const talk = play.state.talk;
  const record = talk ?? play.state.gone;
  const partner = record?.npc ?? null;
  const who = partner === null ? undefined : scene?.cast.find((p) => p.id === partner);
  const open = record !== null;
  const dock = useRef<HTMLDivElement>(null);
  // The sheet is as tall as what is on it, up to the room under the slip, the placard and the clock.
  const measure = (): void => {
    const element = dock.current;
    const stage = element?.offsetParent ?? null;
    if (element === null || stage === null) return;
    // The strip of the acts around the manager lies where the dock does: the dock stands over it.
    const side = document.querySelector<HTMLElement>("aside.side");
    element.style.setProperty("--side-h", `${side === null || side.offsetParent === null ? 0 : Math.ceil(side.getBoundingClientRect().height) + 12}px`);
    const sheet = element.querySelector<HTMLElement>(".talk-strip");
    if (sheet === null) return;
    const bottomOf = (selector: string): number => document.querySelector(selector)?.getBoundingClientRect().bottom ?? 0;
    const ceiling = Math.max(stage.getBoundingClientRect().top, bottomOf(".placard") + 8, bottomOf(".slip") + 8, bottomOf('[data-testid="hud-time"]') + 8);
    // A card of somebody else that has no room beside the sheet lies above it, and takes of its height.
    const card = element.querySelector<HTMLElement>(".person-note");
    const over = card !== null && card.offsetTop + card.offsetHeight <= sheet.offsetTop ? card.offsetHeight + 12 : 0;
    const foot = element.getBoundingClientRect().bottom;
    const room = Math.max(0, Math.floor(foot - over - ceiling));
    element.style.setProperty("--sheet-room", `${room}px`);
    // A list or a request needs some height. Where the open note of the task leaves less, the sheet lies over the foot of the note while one is open.
    const least = Math.max(0, Math.min(SHEET_LEAST, Math.floor(foot - stage.getBoundingClientRect().top - 8)));
    element.style.setProperty("--sheet-least", `${least}px`);
    element.toggleAttribute("data-cramped", room < least);
    element.toggleAttribute("data-low", room < LOW_ROOM);
  };
  useLayoutEffect(measure);
  // The drawings of the people come with the town, before the first talk.
  useEffect(() => void fetchPortraits(), []);
  // Measure again when the window, the task note or the sheet changes size.
  useEffect(() => {
    const slip = document.querySelector(".slip");
    const sheet = dock.current?.querySelector(".talk-strip");
    const watch = new ResizeObserver(measure);
    if (slip !== null) watch.observe(slip);
    if (sheet) watch.observe(sheet);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <div class="talk-dock" data-testid="talk-dock" data-open={open} ref={dock}>
      {person}
      <section class={`talk-strip${open ? " paper-slip" : ""}`} data-testid="talk-strip" data-open={open} data-talking={talk !== null} data-npc={partner ?? ""} aria-label={partner === null ? undefined : t("talk.with", { name: nameOf(scene, partner, lang) })}>
        {record === null || who === undefined ? null : (
          <span class="talk-portrait" data-testid="talk-portrait" aria-hidden="true">
            <span class="talk-portrait-art">
              <PortraitArt id={who.id} mood={moodOf(record)} />
            </span>
            <span class="talk-portrait-sprite">
              <Portrait person={who} size={88} sprites={sprites} />
            </span>
          </span>
        )}
        {children}
      </section>
    </div>
  );
}
