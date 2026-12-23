/**
 * The words of the festival night: what is said over the map of what was given, which closing line an ending gets, whether it has the storyteller, and
 * which false story the storyteller tells. The texts are in the tables of the page (`festival.*`); what is decided here is the choice, from what the
 * ending says happened.
 */
import { type MessageKey, translate } from "../../i18n/index.ts";
import type { Caption } from "../director.ts";
import type { EndingView, Festival, Reveal, SlightedFamily } from "../ending.ts";
import type { Name, Scene } from "../scene.ts";
import { FAMILY_HEADS, WATCHMAN } from "./plan.ts";

/** The hidden ending that has the storyteller: most of the named townsfolk believe a false story about the bridge. */
export const HIDDEN_LEGEND = "hidden_legend_of_lie";

export const OPENING: MessageKey = "festival.open";

/**
 * The closing line of the night. It says what the night really was: whether there was a way across (the bridge or the lane) and whether the two
 * families were together. A full night, which is bridge and peace and the truth told, has a line of its own, and so has a night on which a family was
 * slighted and stayed by its door.
 */
export function closingKey(festival: Pick<Festival, "route" | "together"> & { slighted?: SlightedFamily }, endingId: string): MessageKey {
  if (festival.route === "none") return festival.together ? "festival.close.noWayTogether" : "festival.close.noWayApart";
  if (festival.slighted) return festival.route === "bridge" ? "festival.close.bridgeSlighted" : "festival.close.laneSlighted";
  if (endingId === "ending_full" && festival.route === "bridge" && festival.together) return "festival.close.full";
  if (festival.route === "bridge") return festival.together ? "festival.close.bridgeTogether" : "festival.close.bridgeApart";
  return festival.together ? "festival.close.laneTogether" : "festival.close.laneApart";
}

/** Every closing line, for the tests. */
export const CLOSING_KEYS: readonly MessageKey[] = [
  "festival.close.full",
  "festival.close.bridgeTogether",
  "festival.close.laneTogether",
  "festival.close.bridgeApart",
  "festival.close.laneApart",
  "festival.close.noWayTogether",
  "festival.close.noWayApart",
  "festival.close.bridgeSlighted",
  "festival.close.laneSlighted",
];

/** The people whose English name is a title, which a sentence says with "the", as the core writes them (`sentences.py`). */
const WITH_THE: ReadonlySet<string> = new Set(["cha_laoban", "gengfu", "miaozhu", "mujiang", "sishu_xiansheng", "zhadeng_shifu", "zhangfang", "zuzhang"]);

/** The name of a person for a sentence, in both languages: in English with "the" before a title, with a capital where the sentence begins with it. */
export function sentenceName(scene: Scene, id: string, begins: boolean): Name {
  const name = scene.cast.find((p) => p.id === id)?.name ?? { zh: id, en: id };
  return WITH_THE.has(id) ? { zh: name.zh, en: `${begins ? "The" : "the"} ${name.en}` } : name;
}

/** Some names as one, in the way a sentence of each language lists them. */
export function joinNames(names: readonly Name[]): Name {
  const en = names.map((n) => n.en);
  return { zh: names.map((n) => n.zh).join("、"), en: en.length < 2 ? (en[0] ?? "") : `${en.slice(0, -1).join(", ")} and ${en[en.length - 1]}` };
}

/** A family as the words of the night name it. */
export function familyName(family: "fam_li" | "fam_zhou"): Name {
  const key = family === "fam_li" ? "tonight.family_li" : "tonight.family_zhou";
  return { zh: translate("zh", key), en: translate("en", key) };
}

/** The line about the stalls that were given, or null where none was. */
function stallsCaption(festival: Festival, scene: Scene): Caption | null {
  const holders = [...new Set(festival.stalls.map((s) => s.npc))].map((id) => sentenceName(scene, id, false));
  const [first] = holders;
  if (first === undefined) return null;
  return holders.length === 1 ? { key: "festival.stalls_one", names: { a: first } } : { key: "festival.stalls_many", names: { names: joinNames(holders) } };
}

/** The line about who walks at the head of the parade, or null where the ending names nobody there. */
function leadCaption(festival: Festival, scene: Scene): Caption | null {
  const head = festival.leader || festival.gong;
  if (head === "") return null;
  return head === WATCHMAN ? { key: "festival.lead_gong" } : { key: "festival.lead_other", names: { name: sentenceName(scene, head, true) } };
}

/**
 * The line that goes with the lighting of the main lantern, or null where nobody lights it: both heads of the families, the elder where nobody was
 * chosen, and where somebody was, what stood round them.
 */
function lightCaption(festival: Festival, scene: Scene): Caption | null {
  const [lighter] = festival.lighter;
  if (lighter === undefined) return null;
  if (festival.lighter.length > 1) return { key: "festival.light_both" };
  if (!festival.given) return { key: "festival.light_elder" };
  const name = sentenceName(scene, lighter, true);
  if (festival.slighted !== "") return { key: "festival.light_slighted", names: { name, family: familyName(festival.slighted) } };
  if (!festival.together) return { key: "festival.light_apart", names: { name } };
  const heads: readonly string[] = Object.values(FAMILY_HEADS);
  const other = heads.includes(lighter) ? heads.find((head) => head !== lighter) : undefined;
  if (other !== undefined) return { key: "festival.light_head", names: { name, other: sentenceName(scene, other, false) } };
  return { key: "festival.light_given", names: { name } };
}

/** What the speaker says, under the speaker's name, or null where nobody speaks. */
function wordsCaption(festival: Festival, scene: Scene): Caption | null {
  if (festival.speaker === "" || festival.words === null) return null;
  const name = scene.cast.find((p) => p.id === festival.speaker)?.name ?? { zh: festival.speaker, en: festival.speaker };
  return { key: "festival.words", names: { name, words: festival.words } };
}

/** The acts that have a line of their own. */
const ACTS: Readonly<Record<string, MessageKey>> = {
  shitou: "festival.act_shitou",
  li_xiaomei: "festival.act_li_xiaomei",
  zhou_erlang: "festival.act_zhou_erlang",
  xiao_man: "festival.act_xiao_man",
};

/** The line about the first act of the programme, or null where nobody has a place on it. */
function actCaption(festival: Festival, scene: Scene): Caption | null {
  const first = festival.programme[0]?.npc;
  if (first === undefined) return null;
  const own = ACTS[first];
  return own === undefined ? { key: "festival.act_other", names: { name: sentenceName(scene, first, false) } } : { key: own };
}

/** The kinds of line about what was given, which are said after the opening line and before the storyteller's and the closing one. */
export type GivenKind = "stalls" | "lead" | "light" | "words" | "act";

/** The lines about what was given that the night has, by their kind. A night with no way across has none. */
export function givenCaptions(festival: Festival, scene: Scene): Partial<Record<GivenKind, Caption>> {
  if (festival.route === "none") return {};
  const all: Array<[GivenKind, Caption | null]> = [
    ["stalls", stallsCaption(festival, scene)],
    ["lead", leadCaption(festival, scene)],
    ["light", lightCaption(festival, scene)],
    ["words", wordsCaption(festival, scene)],
    ["act", actCaption(festival, scene)],
  ];
  return Object.fromEntries(all.filter((row): row is [GivenKind, Caption] => row[1] !== null));
}

/** The closing line, with the family it names where one was slighted. */
export function closingCaption(festival: Festival, endingId: string): Caption {
  const key = closingKey(festival, endingId);
  return festival.slighted === "" || festival.route === "none" ? { key } : { key, names: { family: familyName(festival.slighted) } };
}

/** Whether the night has the storyteller at the teahouse door. */
export const hasStoryteller = (ending: Pick<EndingView, "hidden">): boolean => ending.hidden.some((tag) => tag.id === HIDDEN_LEGEND);

/**
 * The false story that spread: of the versions of a story that are not true, the one that most people hold at the end, and among those that are
 * held by as many, the one that was told most often and then the one told last. A version nobody was told and nobody holds did not spread. Null when
 * the reveal has none (an ending that is known by its frame only has no reveal), and the storyteller then tells how the bridge broke without saying it.
 */
export function falseStory(reveal: Reveal | null): Name | null {
  let best: { name: Name; held: number; told: number; last: number } | null = null;
  for (const chain of reveal?.chains ?? []) {
    // Where the chain does not say which versions are true, none of them can be called false.
    if (chain.trueVersions.length === 0) continue;
    const truth = new Set(chain.trueVersions);
    for (const [prop, name] of Object.entries(chain.texts)) {
      if (truth.has(prop)) continue;
      const tellings = chain.told.filter((telling) => telling.prop === prop);
      const held = chain.held[prop] ?? 0;
      if (held === 0 && tellings.length === 0) continue;
      const last = tellings.reduce((most, telling) => Math.max(most, telling.tick), 0);
      const here = { name, held, told: tellings.length, last };
      if (best === null || here.held > best.held || (here.held === best.held && (here.told > best.told || (here.told === best.told && here.last > best.last)))) best = here;
    }
  }
  return best?.name ?? null;
}
