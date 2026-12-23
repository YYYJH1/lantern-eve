import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { type Lang, type MessageKey, pick, translate } from "../../src/i18n/index.ts";
import { en } from "../../src/i18n/en.ts";
import type { Caption } from "../../src/page/director.ts";
import type { Festival } from "../../src/page/ending.ts";
import { closingCaption, givenCaptions } from "../../src/page/festival/words.ts";
import { TOWN_SCENE } from "../support/town-scene.ts";

// What is said over the map of what the manager gave away, row by row of the design's tables, in both languages.

const night = (over: Partial<Festival> = {}): Festival => ({
  route: "bridge",
  together: true,
  lighter: ["li_laotai", "zhou_zhanggui"],
  bearers: {},
  named: [],
  given: false,
  beside: [],
  leader: "",
  gong: "",
  speaker: "",
  words: null,
  stalls: [],
  programme: [],
  slighted: "",
  ...over,
});

/** The words of a caption in a language, as the page draws them (`ui/director.tsx`). */
function said(caption: Caption | undefined, lang: Lang): string | null {
  if (caption === undefined) return null;
  const values: Record<string, string | number> = { ...caption.values };
  for (const [key, name] of Object.entries(caption.names ?? {})) values[key] = pick(name, lang);
  return translate(lang, caption.key as MessageKey, values);
}

const given = (over: Partial<Festival>) => givenCaptions(night(over), TOWN_SCENE);
const both = (caption: Caption | undefined): [string | null, string | null] => [said(caption, "zh"), said(caption, "en")];
const lighter = (id: string, over: Partial<Festival> = {}): Partial<Festival> => ({ lighter: [id], given: true, beside: ["li_laotai", "zhou_zhanggui"].filter((head) => head !== id), ...over });

test.describe("the words of the night", () => {
  test("name the stalls that were given, one of them or all of them, each holder once", () => {
    expect(both(given({ stalls: [{ npc: "li_er", row: "front" }] }).stalls)).toEqual(["集市上，李二的摊子点了灯。", "At the market, the lantern over Li Er's stall was lit."]);
    expect(both(given({ stalls: [{ npc: "cha_laoban", row: "back" }] }).stalls)).toEqual(["集市上，茶馆老板娘的摊子点了灯。", "At the market, the lantern over the Teahouse Keeper's stall was lit."]);
    expect(both(given({ stalls: [{ npc: "zhou_zhanggui", row: "front" }, { npc: "cha_laoban", row: "front" }] }).stalls)).toEqual([
      "集市上，周掌柜、茶馆老板娘的摊子都点了灯。",
      "At the market, lanterns were lit over the stalls of Shopkeeper Zhou and the Teahouse Keeper.",
    ]);
    expect(both(given({ stalls: [{ npc: "zhou_zhanggui", row: "front" }, { npc: "cha_laoban", row: "front" }, { npc: "li_er", row: "back" }] }).stalls)).toEqual([
      "集市上，周掌柜、茶馆老板娘、李二的摊子都点了灯。",
      "At the market, lanterns were lit over the stalls of Shopkeeper Zhou, the Teahouse Keeper and Li Er.",
    ]);
    expect(given({}).stalls).toBeUndefined();
  });

  test("name who walks at the head: the watchman, or somebody else with the watchman behind", () => {
    expect(both(given({ leader: "gengfu" }).lead)).toEqual(["更夫敲着锣，走在灯队最前头。", "The Night Watchman walked at the head of the parade, striking the gong."]);
    expect(both(given({ gong: "gengfu" }).lead)).toEqual(both(given({ leader: "gengfu" }).lead));
    expect(both(given({ leader: "zuzhang", gong: "gengfu" }).lead)).toEqual([
      "族长提着头灯走在最前头，更夫敲着锣跟在后面。",
      "The Clan Elder led the parade with the first lantern. The Night Watchman followed, striking the gong.",
    ]);
    expect(given({}).lead).toBeUndefined();
  });

  test("tell the lighting for each way it can be: both heads, the elder, one who was chosen with the heads by, apart, or with a family away", () => {
    expect(both(given({}).light)).toEqual(["李老太和周掌柜一同点亮了主灯。", "Granny Li and Shopkeeper Zhou lit the main lantern together."]);
    expect(both(given({ lighter: ["zuzhang"], together: false }).light)).toEqual(["族长独自点亮了主灯。", "The elder lit the main lantern alone."]);
    expect(both(given(lighter("li_er")).light)).toEqual([
      "李二点亮了主灯，李老太和周掌柜站在两旁。",
      "Li Er lit the main lantern, with Granny Li and Shopkeeper Zhou standing on either side.",
    ]);
    expect(both(given(lighter("zhou_zhanggui")).light)).toEqual(["周掌柜点亮了主灯，李老太在一旁扶着灯架。", "Shopkeeper Zhou lit the main lantern while Granny Li held the frame steady."]);
    expect(both(given(lighter("li_laotai")).light)).toEqual(["李老太点亮了主灯，周掌柜在一旁扶着灯架。", "Granny Li lit the main lantern while Shopkeeper Zhou held the frame steady."]);
    expect(both(given(lighter("li_er", { together: false })).light)).toEqual([
      "李二点亮了主灯。李、周两家的人一前一后站着，谁也没搭话。",
      "Li Er lit the main lantern. The Lis and the Zhous stood one group behind the other and didn't exchange a word.",
    ]);
    expect(both(given(lighter("li_er", { slighted: "fam_zhou" })).light)).toEqual(["李二点亮了主灯。周家的人一个也没来。", "Li Er lit the main lantern. Nobody from the Zhou family had come."]);
    expect(both(given(lighter("zhou_erlang", { slighted: "fam_li", together: false })).light)).toEqual(["周家二郎点亮了主灯。李家的人一个也没来。", "Zhou Erlang lit the main lantern. Nobody from the Li family had come."]);
    expect(both(given(lighter("cha_laoban")).light)[1]).toBe("The Teahouse Keeper lit the main lantern, with Granny Li and Shopkeeper Zhou standing on either side.");
    expect(given({ lighter: [] }).light).toBeUndefined();
  });

  test("give the speaker's words under the speaker's name, and nothing where nobody speaks or there are no words", () => {
    const words = { zh: "灯会年年好。", en: "Good lanterns every year." };
    expect(both(given({ speaker: "sishu_xiansheng", words }).words)).toEqual(["私塾先生：「灯会年年好。」", "Schoolmaster: “Good lanterns every year.”"]);
    expect(given({ speaker: "li_er" }).words).toBeUndefined();
    expect(given({ words }).words).toBeUndefined();
  });

  test("tell the first act of the programme by its own line, or by the name", () => {
    const first = (id: string) => both(given({ programme: [{ npc: id, slot: 1 }, { npc: "li_er", slot: 2 }] }).act);
    expect(first("shitou")).toEqual(["祠堂前开了场。第一个出场的是石头，一连翻了三个跟头。", "The show began in front of the Ancestral Hall. Shitou went first and turned three somersaults in a row."]);
    expect(first("li_xiaomei")[0]).toContain("李家小妹头一个唱");
    expect(first("zhou_erlang")[1]).toContain("Zhou Erlang played the flute first");
    expect(first("xiao_man")[1]).toContain("Xiaoman went first with the call of a water bird");
    expect(first("mujiang")).toEqual(["祠堂前开了场，头一个出场的是木匠。", "The show began in front of the Ancestral Hall, and the Carpenter was the first on."]);
    expect(given({}).act).toBeUndefined();
  });

  test("say nothing of what was given on a night with no way across", () => {
    expect(givenCaptions(night({ route: "none", lighter: [], leader: "zuzhang", stalls: [{ npc: "li_er", row: "front" }], programme: [{ npc: "shitou", slot: 1 }] }), TOWN_SCENE)).toEqual({});
  });

  test("close with the line for the night, which does not say who lit the lantern, and names the family that stayed away", () => {
    const close = (over: Partial<Festival>, id: string) => both(closingCaption(night(over), id));
    expect(close({}, "ending_full")).toEqual(["游灯的队伍过了石桥。这一晚，李、周两家的灯挂在了一处。", "The lantern parade crossed the mended bridge. That night the Lis and the Zhous hung their lanterns side by side."]);
    expect(close({ together: false }, "ending_barely")[0]).toBe("石桥修好了。李、周两家的灯分作前后两队过了河，谁也没等谁。");
    expect(close({ route: "lane", together: false }, "ending_barely")[1]).toBe("The parade took the lane behind the temple. The Lis and the Zhous kept apart the whole way.");
    expect(close({ slighted: "fam_li", together: false }, "ending_barely")).toEqual([
      "石桥修好了，灯队过了河。李家门口的灯，亮了一夜。",
      "The bridge was mended and the parade crossed it. The lanterns of the Li family burned by their own door all night.",
    ]);
    expect(close({ route: "lane", slighted: "fam_zhou", together: false }, "ending_barely")).toEqual([
      "灯队绕过石桥，改走庙后夹道。周家门口的灯，亮了一夜。",
      "The parade took the lane behind the temple. The lanterns of the Zhou family burned by their own door all night.",
    ]);
    for (const [text] of [close({}, "ending_full"), close({ together: false }, "ending_barely"), close({ route: "lane", together: false }, "ending_barely")]) expect(text).not.toMatch(/点/);
  });

  test("have no line of the night or of its sheet that nothing shows", () => {
    const root = path.join(import.meta.dirname, "../../src");
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
    const source = files(root)
      .filter((file) => /\.tsx?$/.test(file) && !file.includes(`${path.sep}i18n${path.sep}`))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const unused = Object.keys(en).filter((key) => /^(festival|tonight)\./.test(key) && !source.includes(`"${key}"`));
    expect(unused).toEqual([]);
  });
});
