import { expect, test } from "@playwright/test";
import { readTasks } from "../../src/page/slice.ts";
import { readTonight } from "../../src/page/tonight.ts";

// What the page takes from a frame for the sheet of tonight's arrangements: `player.tonight`, and the task whose slip opens the sheet.

const EMPTY = { npc: null, asked: [] };

test.describe("player.tonight of a frame", () => {
  test("is nothing where there is none, or where it does not say how the parade goes", () => {
    for (const value of [undefined, null, "bridge", [], {}, { way: "ferry" }]) expect(readTonight(value), JSON.stringify(value)).toBeNull();
  });

  test("reads a missing row as nobody, nothing left and nobody asking", () => {
    expect(readTonight({ way: "none" })).toEqual({
      way: "none",
      together: false,
      slighted: "",
      light: EMPTY,
      lead: EMPTY,
      speak: EMPTY,
      front: { npcs: [], left: 0, asked: [] },
      back: { npcs: [], left: 0, asked: [] },
      slots: { npcs: [], left: 0, asked: [] },
    });
  });

  test("keeps who has what, the programme in the order of its numbers, and leaves out what is not a name or a number", () => {
    const read = readTonight({
      way: "lane",
      together: true,
      slighted: "fam_li",
      light: { npc: "li_er", asked: ["shitou", "", 3] },
      lead: { npc: "", asked: null },
      front: { npcs: ["cha_laoban", 7], left: -1, asked: ["zhou_niangzi"] },
      back: { npcs: [], left: 2.5, asked: [] },
      slots: {
        npcs: [
          { npc: "xiao_man", slot: 3 },
          { npc: "li_xiaomei", slot: 1 },
          { npc: "shitou", slot: 0 },
          { slot: 2 },
        ],
        left: 3,
        asked: [],
      },
    });
    expect(read?.slighted).toBe("fam_li");
    expect(read?.light).toEqual({ npc: "li_er", asked: ["shitou"] });
    expect(read?.lead).toEqual(EMPTY);
    expect(read?.front).toEqual({ npcs: ["cha_laoban"], left: 0, asked: ["zhou_niangzi"] });
    expect(read?.back.left).toBe(0);
    expect(read?.slots).toEqual({
      npcs: [
        { npc: "li_xiaomei", slot: 1 },
        { npc: "xiao_man", slot: 3 },
      ],
      left: 3,
      asked: [],
    });
  });

  test("is opened by the slip of a task that says so, and by no other", () => {
    const task = (panel: unknown) => ({ id: "t_festival_night", kind: "venue", text: { zh: "灯会之夜", en: "Festival night" }, state: "open", panel });
    const read = (panel: unknown) => readTasks({ tasks: [task(panel)] })?.list[0]?.panel;
    expect(read("tonight")).toBe("tonight");
    for (const panel of [undefined, null, "boat", true]) expect(read(panel), String(panel)).toBeUndefined();
  });
});
