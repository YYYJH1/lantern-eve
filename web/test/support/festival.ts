import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, type LanternPage } from "./fixtures.ts";
import * as fake from "./slice.ts";
import { steady } from "./steady.ts";

// What the tests of the festival night share: the cases of the night (each way it can go), the ending and the last frame of the game for each, a page held
// at the last night with the shows on a clock that the test moves by hand, the ways a game comes to its ending (played, loaded, taken to its end), and ways to
// look at what the show has drawn.

/** The town of the other specs, with the show controller and the festival night on, and the shows on a clock that waits for the test. */
export const TOWN = `${fake.TOWN}&director=on&festival=on&showclock=manual`;
/** Where the pictures go, when a folder is named. */
export const SHOTS = process.env.LANTERN_SHOTS_DIR ?? "";
/** The tick of the first night of day 5 (21:00), which the ending is made at. */
export const ENDING_TICK = 10080;

const HEADS = ["li_laotai", "zhou_zhanggui"];
export const BEARERS = { p_li_house: 34, p_zhou_house: 30, p_accountant_home: 8, p_carpenter_home: 6, p_xiaoman_home: 4, p_he_home: 12 };
/** The most people the picture draws: 120. */
export const CROWD = { p_li_house: 44, p_zhou_house: 36, p_accountant_home: 12, p_carpenter_home: 8, p_xiaoman_home: 6, p_he_home: 14 };
const NAMED = [
  { npc: "li_laotai", place: "p_li_house" },
  { npc: "li_da", place: "p_workshop" },
  { npc: "li_er", place: "p_market" },
  { npc: "shitou", place: "p_li_house" },
  { npc: "li_xiaomei", place: "p_li_house" },
  { npc: "zhou_zhanggui", place: "p_zhou_house" },
  { npc: "zhou_niangzi", place: "p_zhou_house" },
  { npc: "zhou_dalang", place: "p_tavern" },
  { npc: "zhou_erlang", place: "p_zhou_house" },
  { npc: "zhou_huoji", place: "p_teahouse" },
  { npc: "cha_laoban", place: "p_teahouse" },
  { npc: "sishu_xiansheng", place: "p_school" },
  { npc: "old_he", place: "p_he_home" },
  { npc: "zuzhang", place: "p_clan_hall" },
  { npc: "zhangfang", place: "p_accountant_home" },
  { npc: "miaozhu", place: "p_temple" },
  { npc: "xiao_man", place: "p_xiaoman_home" },
  { npc: "gengfu", place: "p_watch_post" },
  { npc: "mujiang", place: "p_carpenter_home" },
  { npc: "zhadeng_shifu", place: "p_workshop" },
];

/** One way the night can go: the route of the parade, whether the families are together, who lights the main lantern, how the ending is called, and the hidden ending. */
export interface Case {
  name: string;
  route: "bridge" | "lane" | "none";
  together: boolean;
  lighter: string[];
  ending: "ending_full" | "ending_barely" | "ending_split";
  hidden: boolean;
  /** What the closing line is, in English. */
  closing: string;
}

/**
 * The rows of the design's table of the night (the route, whether the families are together, who lights the lantern, the ending) and its three crossed cases
 * (peace and the bridge with the truth not told; peace and only the lane; no peace and the bridge mended).
 */
export const CASES: Case[] = [
  { name: "full", route: "bridge", together: true, lighter: HEADS, ending: "ending_full", hidden: false, closing: "The lantern parade crossed the mended bridge. That night the Lis and the Zhous hung their lanterns side by side." },
  { name: "peace-not-cleared", route: "bridge", together: true, lighter: HEADS, ending: "ending_barely", hidden: false, closing: "The Lis and Zhous crossed the mended bridge side by side. The neighbours still disagreed about how the railing had broken." },
  { name: "peace-only-the-lane", route: "lane", together: true, lighter: HEADS, ending: "ending_barely", hidden: false, closing: "The bridge still needed work. The Lis and Zhous carried their lanterns together down the lane behind the temple." },
  { name: "no-peace-bridge-mended", route: "bridge", together: false, lighter: ["zuzhang"], ending: "ending_barely", hidden: false, closing: "The bridge was mended. The Lis and the Zhous crossed in separate groups, and neither waited for the other." },
  { name: "no-peace-lane", route: "lane", together: false, lighter: ["zuzhang"], ending: "ending_barely", hidden: false, closing: "The parade took the lane behind the temple. The Lis and the Zhous kept apart the whole way." },
  { name: "split-apart", route: "none", together: false, lighter: [], ending: "ending_split", hidden: false, closing: "Both routes were blocked, so the parade was called off. The Lis lit their own doorway and the Zhous theirs." },
  { name: "split-together", route: "none", together: true, lighter: [], ending: "ending_split", hidden: false, closing: "The families had made peace, but neither the bridge nor the lane was passable. That night the lanterns stayed by the doors." },
  { name: "hidden", route: "bridge", together: true, lighter: HEADS, ending: "ending_full", hidden: true, closing: "The lantern parade crossed the mended bridge. That night the Lis and the Zhous hung their lanterns side by side." },
  { name: "hidden-no-parade", route: "none", together: false, lighter: [], ending: "ending_split", hidden: true, closing: "Both routes were blocked, so the parade was called off. The Lis lit their own doorway and the Zhous theirs." },
];

const LABELS = { ending_full: { zh: "圆满", en: "A perfect night" }, ending_barely: { zh: "勉强", en: "Just enough" }, ending_split: { zh: "两家各点各的灯", en: "Each family lit its own lanterns" } } as const;

/** The people of the picture by district, as many as the ending of a case has: a full night 120, a night that is just enough fewer, a scattered one a handful. */
function bearersOf(c: Case): Record<string, number> {
  if (c.ending === "ending_split") return { p_li_house: 5, p_zhou_house: 4, p_he_home: 1 };
  if (c.ending === "ending_barely") return { p_li_house: 22, p_zhou_house: 20, p_accountant_home: 5, p_he_home: 8 };
  return BEARERS;
}

/** The whole reveal of a game in which a false story about the bridge spread: the Li family wrecked it. */
export const REVEAL = {
  truth: { variant: "v_drunk", label: { zh: "周家大郎醉酒踢的。", en: "Dalang of the Zhou family kicked it, drunk." }, props: ["p2"] },
  chains: [
    {
      id: "ch",
      label: { zh: "从「李二在桥边找灯笼」传成「李家故意毁桥」", en: "From “Li Er was looking for his lantern by the bridge” to “the Li family wrecked the bridge”" },
      texts: {
        p1: { zh: "李二在桥边找灯笼。", en: "Li Er was looking for his lantern by the bridge." },
        p2: { zh: "周家大郎醉酒踢坏了桥。", en: "Dalang of the Zhou family kicked the bridge, drunk." },
        p3: { zh: "李家故意毁桥，不想让周家出风头。", en: "The Li family wrecked the bridge on purpose, to spoil the Zhou family's night." },
        p4: { zh: "李家故意毁桥，不想让周家出风头，还嫁祸给醉汉。", en: "The Li family wrecked the bridge on purpose, to spoil the Zhou family's night, and blamed a drunk." },
      },
      planted: [["p1", "li_er", "li_laotai"]],
      true: ["p1", "p2"],
      told: [
        ["c1", "li_er", "li_laotai", "p1", "", 18],
        ["c2", "zhou_huoji", "zhou_zhanggui", "p2", "", 27],
        ["c3", "zhou_zhanggui", "zhou_niangzi", "p3", "assimilate", 43],
        ["c4", "li_laotai", "li_xiaomei", "p1", "", 60],
        ["c6", "zhou_niangzi", "zhou_huoji", "p3", "sharpen", 80],
        ["c7", "zhou_huoji", "cha_laoban", "p4", "fill", 95],
      ],
      held: [
        ["p1", [["li_laotai", 80, "li_er", 1]]],
        ["p3", [["zhou_niangzi", 70, "zhou_zhanggui", 2], ["zhou_zhanggui", 50, "", 1]]],
        ["p4", [["cha_laoban", 60, "zhou_huoji", 4], ["zhou_huoji", 60, "zhou_niangzi", 3], ["zhou_dalang", 55, "cha_laoban", 5]]],
      ],
      reached: ["li_laotai", "zhou_zhanggui", "zhou_niangzi", "li_xiaomei", "zhou_huoji", "cha_laoban"],
    },
  ],
  believers: { false: ["zhou_zhanggui", "zhou_niangzi", "zhou_huoji", "cha_laoban"], true: ["li_laotai"], none: [] },
  told: { total: 12, mutated: 3 },
};

/** What the player gave out for the night, as the ending's `festival` block says it: the keys that are named replace those of the case. */
export type Night = Record<string, unknown>;

/** The named people of the night, with the ones listed standing at an end of the bridge. */
export const namedAt = (spots: Record<string, "west" | "east">) => NAMED.map((row) => (spots[row.npc] === undefined ? row : { ...row, spot: spots[row.npc] }));

/** A night with something of everything given: a head of the parade, a speaker, a programme, stalls in both rows, and the two heads beside a third person. */
export const GIVEN_NIGHT: Night = {
  given: true,
  lighter: ["li_er"],
  beside: ["li_laotai", "zhou_zhanggui"],
  leader: "shitou",
  gong: "gengfu",
  speaker: "sishu_xiansheng",
  words: { zh: "愿咱们澄溪镇，灯是亮的，话是真的。", en: "May the lanterns of Chengxi burn bright, and may its words be true." },
  stalls: [
    { npc: "cha_laoban", row: "front" },
    { npc: "zhou_niangzi", row: "front" },
    { npc: "zhangfang", row: "back" },
    { npc: "mujiang", row: "back" },
    { npc: "miaozhu", row: "back" },
    { npc: "old_he", row: "back" },
  ],
  programme: [
    { npc: "li_xiaomei", slot: 1 },
    { npc: "zhou_erlang", slot: 2 },
    { npc: "xiao_man", slot: 3 },
  ],
  slighted: "",
};

/** The twenty as a sentence names them, in both languages, and the line of each on the ending page when nothing was given to them. */
const ORDINARY: Record<string, readonly [string, string, string, string]> = {
  li_laotai: ["李老太", "Granny Li", "李老太拄着拐杖，慢慢走过了石桥。总管答应的事办到了，老人家点了点头。", "Granny Li crossed the Stone Bridge slowly, leaning on a stick. The Manager had kept the promise, and the old woman nodded."],
  li_da: ["李大", "Li Da", "李大扛着最后一根竹竿上了桥。总管许李大的，灯会上都兑现了。", "Li Da carried the last pole onto the bridge. Everything the Manager promised Li Da was made good at the festival."],
  li_er: ["李二", "Li Er", "李二糊的灯排在游灯队前头。一路上，没人再提李二弄断栏杆的闲话。", "Li Er's lanterns led the parade. All along the route, nobody repeated the rumour that Li Er had broken the railing."],
  shitou: ["石头", "Shitou", "石头说好要看到最后一盏灯，没一会儿就靠着墙根睡着了，怀里还抱着自己那盏。", "Shitou swore to stay up until the last lantern had gone by, and was soon asleep against a wall, still hugging a little lantern."],
  li_xiaomei: ["李家小妹", "Li Xiaomei", "李家小妹把剩下的灯纸裁成小花，分给了街上的孩子。", "Li Xiaomei cut the leftover lantern paper into little flowers and handed them out to the children in the street."],
  zhou_zhanggui: ["周掌柜", "Shopkeeper Zhou", "周掌柜在桥头跟李老太拱了拱手。总管答应的事都办到了，周掌柜记下了这份情。", "Shopkeeper Zhou bowed to Granny Li at the bridgehead. The Manager kept every promise, and the shopkeeper will not forget it."],
  zhou_niangzi: ["周娘子", "Madam Zhou", "今年的灯会，周娘子讲了一个月。每讲一回，都多出一点来。", "Madam Zhou told the story of this year's festival for a month. It grew a little with every telling."],
  zhou_dalang: ["周家大郎", "Zhou Dalang", "周家大郎蹲在酒肆门口，望着桥那边的灯。一句话没说。", "Zhou Dalang squatted at the door of the tavern, watched the lights at the bridge, and said nothing."],
  zhou_erlang: ["周家二郎", "Zhou Erlang", "周家二郎那晚没出门。屋里有人吹笛子，吹了半支就停了。", "Zhou Erlang stayed in that night. Somebody in the house was playing the flute, and stopped halfway through the tune."],
  zhou_huoji: ["周家伙计", "Zhou's clerk", "周家伙计仍躲在铺子后头，听见有人提到桥，就低下头去。", "Zhou's clerk still kept to the back of the shop and looked down at the floor whenever anyone brought up the bridge."],
  cha_laoban: ["茶馆老板娘", "the Teahouse Keeper", "茶馆老板娘把茶桌摆到了桥头，过桥的人每人一碗茶。", "The teahouse keeper set tables at the bridgehead and gave everyone who crossed a bowl of tea."],
  sishu_xiansheng: ["私塾先生", "the Schoolmaster", "《镇报》给断栏的事留了一块版面。私塾先生想了一夜，只写了一句「尚待查实」。", "The Town Gazette kept a space for the broken railing. The schoolmaster thought about it all night and wrote only “still unconfirmed”."],
  old_he: ["船夫老何", "Boatman He", "桥没通，渡船一夜没歇。老何一船一船把人送过了河，什么也没说。", "The bridge stayed shut and the ferry ran all night. Boatman He took people across boatload by boatload and said nothing."],
  zuzhang: ["族长", "the Clan Elder", "族长在桥头点亮了头一盏灯，李、周两家一同提灯过了桥。总管答应的事都办到了，族簿上记了一笔。", "The elder lit the first lantern at the bridgehead, and the Li and Zhou families crossed together. The Manager kept every promise, and the clan book has a line for it."],
  zhangfang: ["账房", "the Accountant", "修桥的账没有结。账房在那一页夹了张纸条，留着来年再算。", "The bridge account stayed open. The accountant slipped a note between the pages and left it for next year."],
  miaozhu: ["庙祝", "the Temple Keeper", "庙祝在殿前守到后半夜，给每个回家的人留着灯。", "The temple keeper sat up in front of the shrine into the small hours and kept a lamp lit for everyone going home."],
  xiao_man: ["小满", "Xiaoman", "小满还在河滩上钓鱼。那晚的事，再没有人来问。", "Xiaoman went on fishing by the river. Nobody came to ask about that night any more."],
  gengfu: ["更夫", "the Night Watchman", "更夫打着锣走在游灯队前头。这一夜讲起桥的事，没人再打岔了。", "The Night Watchman led the parade with the gong. When the watchman spoke about the bridge that night, nobody cut in."],
  mujiang: ["木匠", "the Carpenter", "木匠把没用上的木楔收回箱子里，说木头放得住，不急这一年。", "The carpenter put the unused wedges back in the chest. Wood keeps, the carpenter said, and a year won't hurt it."],
  zhadeng_shifu: ["扎灯师傅", "the Lantern Maker", "主灯一夜没点。扎灯师傅给它罩上布，在旁边坐了很久。", "The main lantern was never lit. The lantern maker covered it with a cloth and sat beside it for a long while."],
};

/** What the line of somebody says who had something to do, by what it was; the first of these that a person holds is theirs. */
const DONE = {
  light: (zh: string, en: string) => [`主灯是${zh}点的。火苗窜起来的时候，祠堂前静了一静，随后一片叫好。`, `${en} lit the main lantern. There was a hush as the flame caught, and then the cheering began.`] as const,
  lead: (zh: string, en: string) => [`${zh}提着头灯走完了全程。散场以后，好些孩子围过来，都想摸一摸那盏灯。`, `${en} carried the first lantern the whole way. Afterwards the children crowded round, each wanting to touch it.`] as const,
  speak: (zh: string, en: string) => [`${zh}在主灯下说了吉祥话，底下的人齐声应了一句。`, `${en} spoke the blessings under the main lantern, and the crowd answered with one voice.`] as const,
  front: (zh: string, en: string) => [`${zh}的摊子摆在集市前排，到了半夜才收。`, `${en} kept a stall in the front row of the market and didn't close until midnight.`] as const,
  slot: (zh: string, en: string, n: number) => [`${zh}的节目排在第${"一二三四五"[n - 1]}个。演完下来，有人问明年还演不演。`, `${en} was number ${n} on the programme. Afterwards people asked whether the act would be back next year.`] as const,
  back: (zh: string, en: string) => [`${zh}在集市后排摆了个摊，来的多半是熟人。`, `${en} kept a stall in the back row of the market. Most of those who stopped by were friends.`] as const,
};

/** The rows of the ending page after a night: one for each of the twenty in the order of the cast, the row of somebody who had something to do with an id that begins with `given:`. */
export function rowsOf(night: Night): Array<{ npc: string; id: string; text: { zh: string; en: string } }> {
  const given = night as { given?: boolean; lighter?: string[]; leader?: string; speaker?: string; stalls?: Array<{ npc: string; row: "front" | "back" }>; programme?: Array<{ npc: string; slot: number }>; slighted?: string };
  return NAMED.map(({ npc }) => {
    const [zh, en, ordinaryZh, ordinaryEn] = ORDINARY[npc] as readonly [string, string, string, string];
    const done = (id: keyof typeof DONE, line: readonly [string, string]) => ({ npc, id: `given:${id}`, text: { zh: line[0], en: line[1].charAt(0).toUpperCase() + line[1].slice(1) } });
    if (given.given === true) {
      const slot = given.programme?.find((p) => p.npc === npc)?.slot;
      const row = given.stalls?.find((s) => s.npc === npc)?.row;
      if (given.lighter?.includes(npc) === true && given.lighter.length === 1) return done("light", DONE.light(zh, en));
      if (given.leader === npc) return done("lead", DONE.lead(zh, en));
      if (given.speaker === npc) return done("speak", DONE.speak(zh, en));
      if (row === "front") return done("front", DONE.front(zh, en));
      if (slot !== undefined) return done("slot", DONE.slot(zh, en, slot));
      if (row === "back") return done("back", DONE.back(zh, en));
    }
    return { npc, id: given.slighted !== "" && given.slighted !== undefined && npc === (given.slighted === "fam_li" ? "li_laotai" : "zhou_zhanggui") ? "slighted" : "plain", text: { zh: ordinaryZh, en: ordinaryEn } };
  });
}

/** The ending event for a case, as the core writes it: with the whole reveal, or compact, as the frames after it carry it. */
export function endingOf(c: Case, options: { tick?: number; compact?: boolean; bearers?: Record<string, number>; night?: Night; epilogue?: unknown[] } = {}): Record<string, unknown> {
  const whole = {
    kind: "ending",
    tick: options.tick ?? ENDING_TICK,
    ending: c.ending,
    label: LABELS[c.ending],
    hidden: c.hidden ? [{ id: "hidden_legend_of_lie", label: { zh: "谎话成了传说", en: "The lie became a legend" } }] : [],
    inputs: { bridge_fixed: c.route === "bridge", detour_done: c.route === "lane", reconciled: c.together, truth_told: c.ending === "ending_full" },
    passage: c.route === "bridge" ? "mended" : c.route === "lane" ? "detour" : "none",
    promised: 6,
    turnout: c.ending === "ending_full" ? 2400 : c.ending === "ending_barely" ? 900 : 120,
    festival: { route: c.route, together: c.together, lighter: c.lighter, bearers: options.bearers ?? bearersOf(c), named: NAMED, ...options.night },
    reveal: REVEAL,
    epilogue: options.epilogue ?? [],
  };
  if (options.compact !== true) return whole;
  const { reveal: _reveal, epilogue: _epilogue, ...compact } = whole;
  return compact;
}

/** The lanterns at the doors of the households that promised. */
const DOORS = [
  { household: "h_li", place: "p_li_house", x: 7, y: 5 },
  { household: "h_zhou", place: "p_zhou_house", x: 36, y: 5 },
  { household: "h_accountant", place: "p_accountant_home", x: 18, y: 12 },
  { household: "h_he", place: "p_he_home", x: 34, y: 30 },
  { household: "h_carpenter", place: "p_carpenter_home", x: 3, y: 28 },
];

/** Three moments of the game as the core lists them, which the ending page shows a small picture of each. */
export const MOMENTS = [
  { kind: "echo", tick: 812, place: "p_zhou_house", x: 44, y: 6, prop: "p3", from: "zhou_zhanggui" },
  { kind: "both_banks", tick: 3200, place: "p_bridge", x: 27, y: 15 },
  { kind: "together_work", tick: 4490, place: "p_bridge", x: 27, y: 15, round: 3 },
];

/** The frame of the last night: 21:00 of the fifth day, the door lanterns lit, the bridge mended or not. */
export const nightFrame = (c: Case, extras: Record<string, unknown> = {}): Record<string, unknown> => ({
  time: { day: 5, hour: 21, minute: 0, phase: "night" },
  weather: "clear",
  lanterns: DOORS,
  hud: { bridge: { state: c.route === "bridge" ? "mended" : "broken" } },
  notebook: [],
  commitments: [],
  moments: [],
  moment_hold: [],
  ...extras,
});

export const camera = (page: Page) => page.evaluate(() => ({ ...window.__lantern.view.camera.pose(), width: window.__lantern.view.camera.size.width, height: window.__lantern.view.camera.size.height }));
/** Runs the clock of the shows forward, in milliseconds. */
export const advance = (page: Page, ms: number) => page.evaluate((n) => window.__lantern.showClock?.advance(n), ms);
export const reasons = (page: Page): Promise<string[]> => page.evaluate(() => [...(window.__lantern.client.state.stats?.reasons ?? [])]);
/** Waits for a few animation frames, so that the map has drawn what the show put on it. */
export const frames = (page: Page, n = 3) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let left = count;
        const next = (): void => {
          if (--left <= 0) done();
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
    n,
  );

/** What the festival night has made and drawn: the plan, the timeline, what the stage has on the map and how long the show took to update it. */
export const festival = (page: Page) =>
  page.evaluate(() => {
    const s = window.__lantern.festival.stats();
    return JSON.parse(JSON.stringify({ plan: s.plan, timeline: { ...s.timeline, beats: undefined }, stage: s.stage, frames: s.frames, mean: s.mean, p95: s.p95, max: s.max }));
  });

/**
 * Presses a line of the tree of the ending page where a player would, on the line itself a few pixels before it reaches the one who was told. The middle of
 * the box of the line is not on it: a line that turns is not a line through its middle, and the lines of one person who told several share a stretch.
 */
export async function pressTelling(page: Page, id: string): Promise<void> {
  const edge = page.locator(`[data-testid="tree-edge"][data-id="${id}"]`);
  await edge.scrollIntoViewIfNeeded();
  const at = await edge.locator(".tree-edge-hit").evaluate((path: SVGPathElement) => {
    const point = path.getPointAtLength(Math.max(0, path.getTotalLength() - 6));
    const m = path.getScreenCTM() as DOMMatrix;
    return { x: point.x * m.a + point.y * m.c + m.e, y: point.x * m.b + point.y * m.d + m.f };
  });
  await page.mouse.click(at.x, at.y);
}

/** The text of the words over the map, or null if there are none. */
export const words = (page: Page): Promise<string | null> => page.evaluate(() => document.querySelector('[data-testid="director-caption"]')?.textContent ?? null);

/** One line of the words over the map as the browser has set it: what is on it, and how wide it runs. */
export interface WordsLine {
  text: string;
  width: number;
}

/** The lines the words over the map are set in, from the first to the last, read from where the browser put each character. */
export const wordsLines = (page: Page): Promise<WordsLine[]> =>
  page.evaluate(() => {
    const caption = document.querySelector('[data-testid="director-caption"]');
    if (caption === null) return [];
    const lines: Array<{ text: string; top: number; left: number; right: number }> = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(caption, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node !== null; node = walker.nextNode() as Text | null) {
      for (let at = 0; at < node.length; at++) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        // a space where a line is broken takes no room, and has no box
        const box = Array.from(range.getClientRects()).find((r) => r.width > 0.5);
        if (box === undefined) continue;
        // the characters of one line stand at one height, give or take what a face of another script adds
        const line = lines.find((l) => Math.abs(l.top - box.top) < 10);
        if (line === undefined) lines.push({ text: node.data.charAt(at), top: box.top, left: box.left, right: box.right });
        else {
          line.text += node.data.charAt(at);
          line.left = Math.min(line.left, box.left);
          line.right = Math.max(line.right, box.right);
        }
      }
    }
    return lines.sort((a, b) => a.top - b.top).map((l) => ({ text: l.text, width: l.right - l.left }));
  });

/**
 * What is wrong with the way some words are set, or null where nothing is: the last line is left with fewer than three letters or characters (the stops and the
 * spaces do not count: a word and its stop alone on a line are one character alone), or is less than a quarter as wide as the widest line of the words.
 */
export function leftAlone(lines: readonly WordsLine[]): string | null {
  const last = lines[lines.length - 1];
  if (last === undefined || lines.length < 2) return null;
  const letters = Array.from(last.text).filter((char) => /[\p{L}\p{N}]/u.test(char)).length;
  if (letters < 3) return `the last line has ${letters} character${letters === 1 ? "" : "s"} alone: 「${last.text}」`;
  const widest = Math.max(...lines.map((line) => line.width));
  if (last.width < widest / 4) return `the last line is ${Math.round(last.width)} px of ${Math.round(widest)}: 「${last.text}」`;
  return null;
}

/** Puts the animations and the transitions of the page's own style sheets out, for a picture: the words fade in with them, and the manual clock of the show does not move them. */
export async function still(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("*, *::before, *::after { animation: none !important; transition: none !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** Opens the page at the last night of a case, in a language and a theme, the way a game is when it comes to its end: the festival night begins, on a clock that waits for the test. */
export async function openNight(
  lantern: LanternPage,
  c: Case,
  lang: "zh" | "en",
  theme: "light" | "dark",
  options: { moments?: boolean; bearers?: Record<string, number>; night?: Night; epilogue?: unknown[]; query?: string; size?: { width: number; height: number } } = {},
): Promise<Awaited<ReturnType<typeof camera>>> {
  const page = lantern.page;
  await page.setViewportSize(options.size ?? { width: 1280, height: 760 });
  const moments = options.moments === true ? { moments: MOMENTS } : {};
  await fake.openFirstDay(lantern, nightFrame(c, moments), options.query ?? TOWN);
  await lantern.setLang(lang);
  await lantern.setTheme(theme);
  await page.waitForFunction(() => window.__lantern.play.director.port !== null);
  await fake.recordSent(page);
  if (SHOTS !== "") await still(page);
  // where the camera of the player is when the night begins, which it is given back to
  const before = await camera(page);
  const ending = endingOf(c, { bearers: options.bearers, night: options.night, epilogue: options.epilogue });
  await fake.feedFrame(page, nightFrame(c, { ending, ...moments }), [ending]);
  await expect(page.getByTestId("director")).toHaveAttribute("data-show", "festival");
  return before;
}

/**
 * The host sends a game that is loaded from a save that was made at its end, as it does (`runtime.ts`): the page is reset, the whole ending comes, then the
 * last frame of the game with the ending in it, and then the load is done. `notes` is what the save kept for the page, and `epilogue` the rows of the ending page.
 */
export function loadFinished(page: Page, c: Case, extras: Record<string, unknown> = {}, notes?: Record<string, unknown>, epilogue?: unknown[]): Promise<void> {
  const ending = endingOf(c, { epilogue });
  const compact = endingOf(c, { compact: true });
  return page.evaluate(
    ([e, k, frameExtras, saved]) => {
      const client = window.__lantern.client as unknown as { onMessage(message: unknown): void };
      const state = window.__lantern.client.state;
      const base = state.frame as Record<string, unknown>;
      const more = frameExtras as Record<string, unknown>;
      const frame = { ...base, ...more, ending: k, hud: { ...(base.hud as object), ...((more.hud as object | undefined) ?? {}) } };
      client.onMessage({ type: "reset", seed: state.seed ?? 7, scenario: state.scenario ?? "bridge" });
      client.onMessage({ type: "ending", ending: e });
      client.onMessage({ type: "frame", tick: 10080, advanced: false, frame, events: [], clock: { paused: true, rate: [1, 1] } });
      client.onMessage({ type: "loaded", info: { id: 1, name: "ending", tick: 10080, hash: "h", savedHash: "h", match: true, hashesChecked: 1, reissued: 0, cancelledOpen: 0, ...(saved === undefined ? {} : { page: saved }) } });
    },
    [ending, compact, nightFrame(c, extras), notes] as const,
  );
}

/**
 * A recording is taken to its end, as the host of a recording does it (`shared/player.ts`): the page is reset, the scene and the whole ending come, and then the
 * frame of that tick with no events.
 */
export function seekToEnd(page: Page, c: Case, extras: Record<string, unknown> = {}): Promise<void> {
  const whole = endingOf(c);
  const compact = endingOf(c, { compact: true });
  return page.evaluate(
    ([e, k, frameExtras]) => {
      const client = window.__lantern.client as unknown as { onMessage(message: unknown): void };
      const state = window.__lantern.client.state;
      const base = state.frame as Record<string, unknown>;
      const more = frameExtras as Record<string, unknown>;
      const frame = { ...base, ...more, ending: k, hud: { ...(base.hud as object), ...((more.hud as object | undefined) ?? {}) } };
      client.onMessage({ type: "reset", seed: state.seed ?? 7, scenario: state.scenario ?? "bridge" });
      client.onMessage({ type: "ending", ending: e });
      client.onMessage({ type: "frame", tick: 10080, advanced: false, frame, events: [], clock: { paused: true, rate: [1, 1] } });
    },
    [whole, compact, nightFrame(c, extras)] as const,
  );
}

/**
 * A page meets a game that is over in a frame, as a page does that comes back to one: the frame has the compact ending, and the page asks its host for the
 * whole one, which comes a moment later.
 */
export async function meetFinished(page: Page, c: Case, extras: Record<string, unknown> = {}): Promise<void> {
  const whole = endingOf(c);
  const compact = endingOf(c, { compact: true });
  await page.evaluate(
    ([e, k, frameExtras]) => {
      const handle = window.__lantern.client;
      const client = handle as unknown as { onMessage(message: unknown): void };
      const original = handle.call.bind(handle);
      handle.call = ((call: { op: string }) => (call.op === "ending" ? Promise.resolve(e) : original(call as never))) as typeof handle.call;
      const state = handle.state;
      const base = state.frame as Record<string, unknown>;
      const more = frameExtras as Record<string, unknown>;
      const frame = { ...base, ...more, ending: k, hud: { ...(base.hud as object), ...((more.hud as object | undefined) ?? {}) } };
      client.onMessage({ type: "reset", seed: state.seed ?? 7, scenario: state.scenario ?? "bridge" });
      client.onMessage({ type: "frame", tick: 10080, advanced: false, frame, events: [], clock: { paused: true, rate: [1, 1] } });
    },
    [whole, compact, nightFrame(c, extras)] as const,
  );
}

/** A picture of the page. */
export async function shoot(page: Page, name: string): Promise<void> {
  await frames(page, 4);
  await steady(page);
  await page.screenshot({ path: path.join(SHOTS, name) });
}

/** The task of the last night before the night has come: it only waits, and its slip opens the sheet of the arrangements. */
export const NIGHT_TASK = {
  id: "t_festival_night",
  kind: "venue",
  job: null,
  text: { zh: "灯会之夜", en: "Festival night" },
  why: { zh: "今夜游灯要过河。天黑前，石桥和夹道至少得通一条。", en: "Tonight the parade must cross the river. The bridge or the lane needs to be open by dark." },
  next: { zh: "查清石桥或夹道能否通行。傍晚到桥边等候游灯。", en: "Check whether the bridge or the lane is open. Go to the bridge this evening for the parade." },
  state: "open",
  blocker: null,
  action: null,
  window: { day: 5, from: 18, to: 21, place: "p_bridge" },
  expected: null,
  panel: "tonight",
};

/** `player.tonight` as the core sends it: nothing has been given yet, and some have asked. */
export const NOTHING_SETTLED: Record<string, unknown> = {
  way: "bridge",
  together: false,
  slighted: "",
  light: { npc: null, asked: ["li_laotai"] },
  lead: { npc: null, asked: ["zhou_zhanggui"] },
  speak: { npc: null, asked: [] },
  front: { npcs: [], left: 2, asked: ["cha_laoban"] },
  back: { npcs: [], left: 4, asked: [] },
  slots: { npcs: [], left: 5, asked: ["li_xiaomei"] },
};

/** Half of it is given: the lantern, one stall in each row and the first place on the programme; the families have made peace. */
export const HALF_SETTLED: Record<string, unknown> = {
  way: "bridge",
  together: true,
  slighted: "",
  light: { npc: "li_er", asked: [] },
  lead: { npc: null, asked: ["shitou"] },
  speak: { npc: null, asked: [] },
  front: { npcs: ["cha_laoban"], left: 1, asked: ["zhou_niangzi"] },
  back: { npcs: ["zhangfang", "mujiang"], left: 2, asked: [] },
  slots: { npcs: [{ npc: "li_xiaomei", slot: 1 }], left: 4, asked: ["zhou_erlang"] },
};

/** Every row is filled, and the Li family has the lantern while the Zhou family has nothing to do. */
export const SLIGHTED: Record<string, unknown> = {
  way: "lane",
  together: false,
  slighted: "fam_zhou",
  light: { npc: "li_laotai", asked: [] },
  lead: { npc: "gengfu", asked: [] },
  speak: { npc: "sishu_xiansheng", asked: [] },
  front: { npcs: ["cha_laoban", "li_er"], left: 0, asked: ["zhou_niangzi"] },
  back: { npcs: ["zhangfang", "mujiang", "miaozhu", "old_he"], left: 0, asked: ["xiao_man"] },
  slots: { npcs: [{ npc: "li_xiaomei", slot: 1 }, { npc: "shitou", slot: 2 }, { npc: "xiao_man", slot: 3 }, { npc: "zuzhang", slot: 4 }, { npc: "zhadeng_shifu", slot: 5 }], left: 0, asked: ["li_da"] },
};

/** The last day at noon, with the task of the night followed and `player.tonight` as the core would send it. */
export async function openArrangements(lantern: LanternPage, tonight: Record<string, unknown>, lang: "zh" | "en", theme: "light" | "dark", size = { width: 1280, height: 720 }): Promise<void> {
  const page = lantern.page;
  await page.setViewportSize(size);
  await fake.openFirstDay(lantern, { time: { day: 5, hour: 12, minute: 0, phase: "day" } });
  await lantern.setLang(lang);
  await lantern.setTheme(theme);
  if (SHOTS !== "") await still(page);
  await fake.recordSent(page);
  const player = await fake.playerOf(page);
  await fake.feedFrame(page, { tasks: [NIGHT_TASK], tracked: NIGHT_TASK.id, player: { ...player, tonight } });
}
